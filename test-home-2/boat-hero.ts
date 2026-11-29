import * as THREE from "three";
import { FoldSheet } from "../test-home/work/scene/boat";
import { createWater, waveHeight } from "../test-home/work/scene/water";
import { setupLighting } from "../test-home/work/scene/lighting";
import { createPaperMaterial } from "../test-home/work/scene/paperMaterial";
import { bodyFont, introDuration, loadCertificationLogos, paintPoster, type Palette } from "./poster";
import { initTextMotion } from "../assets/js/test-2-text-motion.js";

type Elements = {
  story: HTMLElement;
  stage: HTMLElement;
  artwork: HTMLCanvasElement;
  canvas: HTMLCanvasElement;
};

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const smooth = (start: number, end: number, value: number) => {
  const t = clamp((value - start) / (end - start));
  return t * t * (3 - 2 * t);
};

/** One downward gesture starts the complete fold, landing, and sailing sequence. */
export function mountBoatHero({ story, stage, artwork, canvas }: Elements) {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const preference = matchMedia("(prefers-reduced-motion: reduce)");
  const ctx = artwork.getContext("2d")!;
  const layout = stage.querySelector<HTMLElement>(".hero-layout")!;
  const introduction = story.querySelector<HTMLElement>(".boat-intro")!;
  let introductionPrepared = false;
  function revealIntroduction() {
    if (introductionPrepared) return;
    introductionPrepared = true;
    const heading = introduction.querySelector("h2")!;
    const label = heading.textContent?.trim() || "";
    initTextMotion({ headingSelector: ".boat-intro h2", paragraphSelector: ".boat-intro p" });
    // The static fallback may still be hidden while its canvas initializes.
    heading.setAttribute("aria-label", label);
  }
  const card = document.createElement("canvas");
  const back = document.createElement("canvas");
  back.width = back.height = 32;
  const css = getComputedStyle(document.documentElement);
  const palette: Palette = {
    dark: false,
    background: css.getPropertyValue("--bg-primary").trim(),
    ink: css.getPropertyValue("--text-primary").trim(),
    accent: css.getPropertyValue("--accent").trim(),
  };
  const backContext = back.getContext("2d")!;
  backContext.fillStyle = palette.accent;
  backContext.fillRect(0, 0, 32, 32);

  let renderer: THREE.WebGLRenderer | undefined;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.05, 60);
  const landingCamera = camera.clone();
  const water = createWater();
  // Fade only the water and its reflection into the page, keeping the mint
  // paper and opening typography crisp throughout the full-screen scene.
  const viewportHeight = { value: 1 };
  const bottomFade = "smoothstep(0.08, 0.38, gl_FragCoord.y / uViewportHeight)";
  water.mesh.material.uniforms.uViewportHeight = viewportHeight;
  water.mesh.material.fragmentShader = water.mesh.material.fragmentShader
    .replace("uniform float uReveal;", "uniform float uReveal;\nuniform float uViewportHeight;")
    .replace("uReveal * fade", `uReveal * fade * ${bottomFade}`);
  const waterY = -0.62;
  water.mesh.position.y = waterY;
  water.mesh.visible = false;
  scene.add(water.mesh);
  let lighting: ReturnType<typeof setupLighting> | undefined;
  const frontTexture = new THREE.CanvasTexture(card);
  const backTexture = new THREE.CanvasTexture(back);
  frontTexture.colorSpace = backTexture.colorSpace = THREE.SRGBColorSpace;
  const paper = createPaperMaterial("plain", frontTexture, backTexture);
  // Match the flat poster's exact mint at rest, then introduce directional
  // shading as the paper turns. Both faces are the same mint paper stock.
  const shade = { value: 0 };
  const compilePaper = paper.material.onBeforeCompile;
  paper.material.toneMapped = true;
  paper.material.onBeforeCompile = (shader, webgl) => {
    compilePaper.call(paper.material, shader, webgl);
    shader.uniforms.uHeroShade = shade;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uHeroShade;")
      .replace("#include <opaque_fragment>", `
        outgoingLight = mix(diffuseColor.rgb, outgoingLight, uHeroShade);
        #include <opaque_fragment>
      `)
      .replace("#include <tonemapping_fragment>", `
        #ifdef TONE_MAPPING
          gl_FragColor.rgb = mix(gl_FragColor.rgb, toneMapping(gl_FragColor.rgb), uHeroShade);
        #endif
      `);
  };
  paper.material.customProgramCacheKey = () => "hero-mint-paper";
  paper.uniforms.uEdge.value = 0;
  const aspect = 0.75;
  const fold = new FoldSheet(aspect, paper.material);
  const stretch = new THREE.Group();
  const boat = new THREE.Group();
  stretch.add(fold.mesh);
  boat.add(stretch);
  scene.add(boat);
  fold.mesh.castShadow = true;
  fold.mesh.receiveShadow = true;
  const reflectionPaper = createPaperMaterial("plain", frontTexture, backTexture);
  const compileReflection = reflectionPaper.material.onBeforeCompile;
  reflectionPaper.material.onBeforeCompile = (shader, webgl) => {
    compileReflection.call(reflectionPaper.material, shader, webgl);
    shader.uniforms.uViewportHeight = viewportHeight;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uViewportHeight;")
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>\ngl_FragColor.a *= ${bottomFade};`);
  };
  reflectionPaper.material.customProgramCacheKey = () => "hero-reflection-fade";
  reflectionPaper.material.transparent = true;
  reflectionPaper.material.depthWrite = false;
  reflectionPaper.material.opacity = 0;
  reflectionPaper.material.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), waterY)];
  const reflection = new THREE.Mesh(fold.mesh.geometry, reflectionPaper.material);
  reflection.matrixAutoUpdate = false;
  reflection.frustumCulled = false;
  reflection.visible = false;
  scene.add(reflection);
  const mirror = new THREE.Matrix4().makeTranslation(0, 2 * waterY, 0)
    .multiply(new THREE.Matrix4().makeScale(1, -1, 1));
  const home = new THREE.Vector3();
  const exitPoint = new THREE.Vector3();
  const start = new THREE.Vector3();
  const destination = new THREE.Vector3();
  const startCamera = new THREE.Vector3();
  const endCamera = new THREE.Vector3();
  const look = new THREE.Vector3();
  const endLook = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  const waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -waterY);

  let ready = false;
  let lost = false;
  let dirty = true;
  let width = 0;
  let height = 0;
  let frame = 0;
  let previousTime = 0;
  type Playback = "idle" | "playing" | "resting" | "exiting" | "advancing" | "complete";
  let playback: Playback = "idle";
  let sequence = 0;
  let advanceTime = 0;
  let advanceFrom = 0;
  let advanceTo = 0;
  let touchY = 0;
  let touchPlayback: Playback = "idle";
  let lastWheelTime = -Infinity;
  let lastScrollY = scrollY;
  const nextSection = document.querySelector<HTMLElement>("#work-section");

  function setPlayback(value: Playback) {
    playback = value;
    story.dataset.playback = value;
  }

  function unlock() {
    document.documentElement.classList.remove("boat-transition");
  }

  function startAnimation() {
    if ((playback !== "idle" && playback !== "resting") || !ready || !renderer || lost || preference.matches) return false;
    const bounds = story.getBoundingClientRect();
    if (bounds.top > 2 || bounds.bottom < innerHeight * 0.5) return false;
    const leaving = playback === "resting";
    setPlayback(leaving ? "exiting" : "playing");
    sequence = leaving ? 3.4 : 0;
    previousTime = 0;
    introStart = -Infinity;
    dirty = true;
    document.documentElement.classList.add("boat-transition");
    window.scrollTo({ top: scrollY + bounds.top, behavior: "instant" });
    schedule();
    return true;
  }

  function advance() {
    setPlayback("advancing");
    advanceTime = 0;
    advanceFrom = scrollY;
    advanceTo = nextSection ? scrollY + nextSection.getBoundingClientRect().top : scrollY + innerHeight;
    unlock();
  }

  function isPlaying() {
    return playback === "playing" || playback === "exiting" || playback === "advancing";
  }
  let introStart: number | undefined;
  let entering = true;
  let visible = true;
  let time = 0;
  let previousSequence = 0;
  let rect = { x: 0, y: 0, size: 1 };

  function schedule() {
    if (ready && !signal.aborted && !frame) frame = requestAnimationFrame(render);
  }

  function updateMode() {
    if (!preference.matches && !lost && !renderer) {
      try {
        renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
        renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
        renderer.setClearColor(0x000000, 0);
        renderer.localClippingEnabled = true;
        lighting = setupLighting(renderer, scene);
        frontTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      } catch {
        lost = true;
      }
    }
    const enabled = Boolean(renderer && !lost && !preference.matches);
    story.classList.toggle("has-boat", enabled);
    canvas.hidden = !enabled;
    story.dataset.static = String(!enabled);
    if (!enabled) introduction.setAttribute("aria-hidden", "false");
    if (!enabled) {
      revealIntroduction();
      artwork.style.opacity = "1";
      artwork.style.visibility = "visible";
      artwork.style.transform = "none";
      if (isPlaying()) { setPlayback("complete"); unlock(); }
    }
    width = height = 0;
    dirty = true;
    schedule();
  }

  let floatTime = 0;
  function render(now: number) {
    frame = 0;
    if (document.hidden) return;
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    const enabled = Boolean(renderer && !lost && !preference.matches);
    const resized = w !== width || h !== height;
    if (resized) {
      width = w;
      height = h;
      renderer?.setSize(w, h, false);
      viewportHeight.value = canvas.height;
      dirty = true;
    }
    const dt = previousTime ? Math.min(50, now - previousTime) : 16.7;
    previousTime = now;
    if (playback === "playing") sequence = Math.min(3.4, sequence + dt / 1000);
    if (playback === "exiting") sequence = Math.min(5.25, sequence + dt / 1000);
    if (playback === "advancing") {
      advanceTime = Math.min(0.9, advanceTime + dt / 1000);
      const t = advanceTime / 0.9;
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      window.scrollTo({ top: THREE.MathUtils.lerp(advanceFrom, advanceTo, eased), behavior: "instant" });
      if (advanceTime >= 0.9) {
        setPlayback("complete");
        lastScrollY = scrollY;
      }
    }
    introStart ??= now;
    if (preference.matches) introStart = -Infinity;
    const elapsed = now - introStart;
    const floating = enabled && visible && (playback === "idle" || (playback === "playing" && sequence < 0.6));
    if (floating && elapsed >= introDuration) floatTime += dt / 1000;
    const refreshCard = dirty || elapsed < introDuration || entering;
    if (refreshCard || floating) {
      const layoutBounds = layout.getBoundingClientRect();
      const stageBounds = stage.getBoundingClientRect();
      const previousCardWidth = card.width;
      rect = paintPoster(artwork, card, ctx, w, h, palette, enabled ? elapsed : Infinity, {
        x: layoutBounds.left - stageBounds.left,
        y: layoutBounds.top - stageBounds.top,
        width: layoutBounds.width,
        height: layoutBounds.height,
      }, preference.matches ? 0 : floatTime, refreshCard);
      // Resizing a canvas texture requires fresh GPU storage, including its mipmaps.
      if (card.width !== previousCardWidth) frontTexture.dispose();
      if (refreshCard) frontTexture.needsUpdate = true;
      if (!enabled) {
        ctx.setTransform(artwork.width / w, 0, 0, artwork.height / h, 0, 0);
        ctx.drawImage(card, rect.x, rect.y, rect.size, rect.size);
      }
      artwork.hidden = false;
      stage.classList.add("is-painted");
      dirty = false;
    }
    entering = elapsed < introDuration;

    if (enabled && renderer) {
      // Original Between Shores choreography: fade surroundings, fold, move
      // the camera, reveal water, lower the boat, ripple, then gently float.
      const range = (from: number, to: number) => clamp((sequence - from) / (to - from));
      const easeInOut = (t: number) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const folded = range(0.12, 1.87);
      const camMix = easeInOut(range(0.25, 1.95));
      const boatMix = easeInOut(range(0.3, 1.75));
      const away = w < 700 ? smooth(0, 0.12, sequence) : Math.pow(range(0, 0.6), 3);
      const reveal = 1 - Math.pow(1 - range(0.55, 1.65), 2);
      const lift = 0.34 * smooth(0.12, 0.3, sequence) * (1 - Math.pow(range(1.72, 2.22), 3));
      const bob = (1 - Math.cos(Math.PI * range(2.2, 3.4))) / 2;
      const mobile = w < 700;
      const showIntro = sequence >= 2.18 && sequence < 3.8;
      story.dataset.boatIntro = String(showIntro);
      introduction.setAttribute("aria-hidden", String(!showIntro));
      if (showIntro) revealIntroduction();
      story.dataset.boatLogos = String(sequence >= 2.18);
      time += dt / 1000;
      artwork.style.opacity = String(1 - away);
      // Explicit visibility also clears Safari’s composited canvas once faded.
      artwork.style.visibility = away >= 1 ? "hidden" : "visible";
      artwork.style.transform = `translateY(${-24 * away}px)`;
      fold.setProgress(folded);
      paper.uniforms.uBoatRule.value = reflectionPaper.uniforms.uBoatRule.value = fold.boatRule;
      shade.value = smooth(0, 0.12, folded);
      stretch.scale.x = THREE.MathUtils.lerp(1 / aspect, 1, smooth(0, 0.24, folded));

      // Perspective starts pixel-aligned with the existing square card.
      const distance = h / (2 * rect.size * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      startCamera.set(0, 0, distance);
      endCamera.set(0, mobile ? 0.9 : 0.5, distance * (mobile ? 0.82 : 0.98));
      endLook.set(0, mobile ? -0.62 : -0.38, mobile ? -0.9 : -0.4);
      camera.aspect = landingCamera.aspect = w / h;
      landingCamera.position.copy(endCamera);
      landingCamera.lookAt(endLook);
      landingCamera.updateProjectionMatrix();
      landingCamera.updateMatrixWorld();
      // The settled composition pairs the introduction with the boat on the right.
      const landingY = mobile ? -0.38 : -0.2;
      ray.setFromCamera(new THREE.Vector2(mobile ? 0 : 0.32, landingY), landingCamera);
      if (!ray.ray.intersectPlane(waterPlane, home)) home.set(0, waterY, 0);
      camera.position.lerpVectors(startCamera, endCamera, camMix);
      look.copy(endLook).multiplyScalar(camMix);
      camera.lookAt(look);
      camera.updateProjectionMatrix();

      const scale = THREE.MathUtils.lerp(1, mobile ? 1.15 : 1.42, boatMix);
      const pixelsPerWorld = h / (2 * landingCamera.position.distanceTo(home)
        * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      const draft = (mobile ? 16 : 24) / pixelsPerWorld;
      // Use the template's accelerating sail-out, sized to clear this viewport.
      ray.setFromCamera(new THREE.Vector2(1, landingY), landingCamera);
      if (!ray.ray.intersectPlane(waterPlane, exitPoint)) exitPoint.copy(home).add(new THREE.Vector3(3, 0, 0));
      const sail = Math.pow(range(3.4, 5.15), 3);
      const boatX = home.x + Math.max(2.6, exitPoint.x - home.x + scale * 1.25) * sail;
      const wave = waveHeight(boatX, home.z, time) * bob;
      start.set((rect.x + rect.size / 2 - w / 2) / rect.size,
        (h / 2 - rect.y - rect.size / 2) / rect.size, 0);
      destination.set(boatX, waterY - draft + aspect / 2 * scale + wave + lift, home.z);
      boat.position.lerpVectors(start, destination, boatMix);
      const turn = smooth(0, 0.32, folded);
      const pitch = THREE.MathUtils.lerp(0.28 * turn * (1 - smooth(0.5, 0.9, folded)), 0.05, boatMix)
        + Math.sin(time * 1.1) * 0.022 * bob;
      const yaw = THREE.MathUtils.lerp(-0.5 * turn, -0.62, boatMix);
      boat.rotation.set(pitch, yaw, Math.sin(time * 0.8 + 0.6) * 0.035 * bob, "YXZ");
      boat.scale.setScalar(scale);
      boat.updateMatrixWorld(true);
      const touch = clamp(1 - lift * 6) * reveal * boatMix;
      water.uniforms.uTime.value = time;
      water.uniforms.uReveal.value = reveal;
      water.uniforms.uBoat.value.set(boatX, home.z, touch);
      water.uniforms.uWakeA.value.set(home.x, home.z);
      water.uniforms.uWakeT.value = sequence < 5.15 ? time + 1e6 : time;
      boat.visible = sequence < 5.25;
      if (sequence >= 2.18 && previousSequence < 2.18) {
        water.uniforms.uRipple.value.set(home.x, home.z, time, 0.04);
      } else if (sequence < 2.18) {
        water.uniforms.uRipple.value.set(home.x, home.z, -100, 0);
      }
      previousSequence = sequence;
      water.mesh.visible = reveal > 0.001;
      reflection.matrix.copy(mirror).multiply(fold.mesh.matrixWorld);
      reflection.matrixWorldNeedsUpdate = true;
      reflectionPaper.material.opacity = 0.1 * touch;
      reflection.visible = touch > 0.01 && boat.visible;
      renderer.render(scene, camera);
      story.dataset.foldProgress = folded.toFixed(3);
      story.dataset.waterReveal = reveal.toFixed(3);
      story.dataset.sailProgress = sail.toFixed(3);
      if (playback === "playing" && sequence >= 3.4) {
        setPlayback("resting");
        unlock();
      }
      if (playback === "exiting" && sequence >= 5.25) advance();
    }
    if (elapsed < introDuration || floating || isPlaying() || (enabled && visible && water.mesh.visible)) schedule();
  }

  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) { previousTime = 0; schedule(); }
  });
  visibility.observe(stage);
  const resize = new ResizeObserver(schedule);
  resize.observe(stage);
  story.dataset.playback = playback;
  window.addEventListener("wheel", (event) => {
    const now = performance.now();
    const freshGesture = now - lastWheelTime > 220;
    lastWheelTime = now;
    // A trackpad's momentum belongs to the first gesture, not the next screen.
    if (playback === "resting" && event.deltaY > 0 && !freshGesture) { event.preventDefault(); return; }
    if (isPlaying()) { event.preventDefault(); return; }
    if (event.deltaY > 0 && Math.abs(event.deltaY) >= Math.abs(event.deltaX) && startAnimation()) event.preventDefault();
  }, { passive: false, signal });
  window.addEventListener("touchstart", (event) => {
    touchY = event.touches[0]?.clientY ?? 0;
    touchPlayback = playback;
  }, { passive: true, signal });
  window.addEventListener("touchmove", (event) => {
    if (playback === "resting" && touchPlayback !== "resting") { event.preventDefault(); return; }
    if (isPlaying()) { event.preventDefault(); return; }
    if (event.touches.length === 1 && touchY - event.touches[0].clientY > 8 && startAnimation()) event.preventDefault();
  }, { passive: false, signal });
  window.addEventListener("keydown", (event) => {
    const interactive = (event.target as Element).closest("a, button, input, textarea, select, [contenteditable]");
    if (interactive) return;
    if (playback === "resting" && event.repeat) { event.preventDefault(); return; }
    const scrollingKeys = ["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "];
    if (isPlaying() && scrollingKeys.includes(event.key)) { event.preventDefault(); return; }
    if (!event.shiftKey && ["ArrowDown", "PageDown", " "].includes(event.key) && startAnimation()) event.preventDefault();
  }, { signal });
  // Explicit navigation remains available, including while the intro is playing.
  story.addEventListener("click", (event) => {
    if ((event.target as Element).closest("a[href]")) {
      setPlayback("complete");
      unlock();
    }
  }, { signal });
  window.addEventListener("scroll", () => {
    // Returning from the work section restores the settled introduction screen.
    if (playback === "complete" && sequence >= 5.25 && scrollY < lastScrollY && story.getBoundingClientRect().bottom > 0) {
      sequence = previousSequence = 3.4;
      setPlayback("resting");
    }
    if ((playback === "idle" || playback === "resting") && scrollY > lastScrollY && !location.hash) startAnimation();
    lastScrollY = scrollY;
    schedule();
  }, { passive: true, signal });
  document.addEventListener("visibilitychange", schedule, { signal });
  preference.addEventListener("change", updateMode, { signal });
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    lost = true;
    updateMode();
  }, { signal });
  Promise.allSettled([
    loadCertificationLogos(),
    document.fonts.load('200 120px "Editorial"'),
    document.fonts.load(`300 32px ${bodyFont}`),
  ]).then(() => {
    if (signal.aborted) return;
    ready = true;
    updateMode();
  });

  return {
    dispose() {
      lifetime.abort();
      unlock();
      cancelAnimationFrame(frame);
      resize.disconnect();
      visibility.disconnect();
      water.mesh.geometry.dispose();
      water.mesh.material.dispose();
      reflectionPaper.material.dispose();
      lighting?.env.dispose();
      lighting?.key.shadow.map?.dispose();
      fold.mesh.geometry.dispose();
      paper.material.dispose();
      frontTexture.dispose();
      backTexture.dispose();
      renderer?.dispose();
    },
  };
}
