export type Entry = {
  no: string;
  day: string;
  watch: string;
  date: string;
  dateShort: string;
  title: string;
  place: string;
  region: string;
  coords: string;
  author: string;
  role: string;
  text: string;
  photo: string;
  video?: string;
  alt: string;
  pencil: string;
  frame: string;
  href: string;
  comingSoon?: boolean;
  company: string;
  impact: string;
};

const projects = [
  {
    company: "Microsoft",
    impact: "30M+ users · 120+ countries · Increased usage",
    title: "Making anyone a Copilot agent builder",
    text: "Designing AI products at global scale, making complex systems easier to understand and use.",
    photo: "/assets/work-gallery/posters/copilot.webp",
    video: "/assets/img/copilot-cover-hq.mp4",
    href: "/work/copilot-agent-builder/",
    discipline: "AI product design",
  },
  {
    company: "TidalHaus",
    impact: "1.8× weekly active users · 1.5× retention",
    title: "Bringing AI into a complex construction product",
    text: "Bringing AI into construction workflows, with 1.8× weekly active users, 1.5× retention, and 2.3× new accounts.",
    photo: "/assets/work-gallery/posters/tidalhaus.webp",
    video: "/assets/img/tidalhaus-cover-hq.mp4",
    href: "/work/tidalhaus/",
    discipline: "Product design",
  },
  {
    company: "Alana AI",
    impact: "0 → 1 · +26% revenue · LATAM & Europe",
    title: "Designing trust into an AI platform",
    text: "Designing an AI platform from zero to one, supporting growth across Latin America and Europe.",
    photo: "/assets/work-gallery/posters/alana-platform.webp",
    video: "/portfolio-demo/assets/alana-cover-hq.mp4",
    href: "/work/alana-platform/",
    discipline: "AI platform",
  },
  {
    company: "Alana AI",
    impact: "0 → 1 · Shared design language",
    title: "Leading the creation of a design system",
    text: "Creating a shared design language to reduce feature time to market and strengthen brand consistency.",
    photo: "/assets/work-gallery/posters/alana-design-system.webp",
    video: "/assets/img/alana-ds/design-system-hero.webm",
    href: "/work/alana-design-system/",
    discipline: "Design systems",
  },
  {
    company: "Personal project",
    impact: "Agentic workflow · Design to code",
    title: "Building my own design-to-code agent",
    text: "UI Forge: a governed design-system-to-code workflow that connects design systems with implementation.",
    photo: "/assets/work-gallery/posters/ui-forge.webp",
    href: "",
    comingSoon: true,
    discipline: "Agentic workflow",
  },
];

export const ENTRIES: Entry[] = projects.map((project, index) => ({
  ...project,
  no: String(index + 1).padStart(2, "0"),
  day: String(index + 1),
  watch: project.discipline,
  date: project.discipline,
  dateShort: "Selected work",
  place: project.company,
  region: "",
  coords: "",
  author: "Marcel Rosa",
  role: "Product designer",
  alt: project.title,
  pencil: project.company,
  frame: `MR${index + 1}`,
}));
