import {
  BrainIcon,
  BrushIcon,
  DatabaseIcon,
  DocIcon,
  GearIcon,
  LayoutGridIcon,
  MicrophoneIcon,
  PlayIcon,
  SoundIcon,
  SparkIcon,
  UploadIcon,
} from "@/icons";
import type { NavSection } from "@/components/layout/app-layout/sidebar/types";
import { paths } from "@/lib/paths";

/**
 * The sidebar, section by section. Labels: `sidebar.groups.<section key>` and
 * `sidebar.items.<item key>` in both message files. Sections with no visible
 * items (e.g. admin-only) are hidden automatically.
 */
export const navSections: NavSection[] = [
  {
    key: "production",
    items: [
      {
        icon: <LayoutGridIcon className="size-6" />,
        key: "dashboard",
        path: paths.overview,
      },
      {
        // The film-and-scissors logo, used as a mask so it takes the menu's colour (active, hover, dark) like the icons.
        icon: (
          <span
            aria-hidden
            className="size-6 shrink-0 bg-current [mask-image:url(/images/brands/projects.png)] [mask-position:center] [mask-repeat:no-repeat] [mask-size:contain]"
          />
        ),
        key: "projects",
        path: paths.projects,
        // A project's detail page and the video studio live under Projects.
        activePaths: [paths.projectDetail, paths.studio],
      },
      {
        // Threads' own logo (a black tile: a thin ring keeps it visible on the dark sidebar).
        icon: <img src="/images/brands/threads.png" alt="" className="size-6 rounded-md dark:ring-1 dark:ring-white/20" />,
        key: "threadsVideo",
        path: paths.threadsVideo,
        activePaths: [paths.threadsVideoMake],
      },
      {
        // CapCut's own logo (Wikimedia Commons), so the module reads as CapCut at a glance.
        icon: <img src="/images/brands/capcut.png" alt="" className="size-6 rounded-md" />,
        key: "capcutTemplates",
        path: paths.capcutTemplates,
        needsCapcut: true,
      },
    ],
  },
  {
    key: "library",
    items: [
      {
        icon: <UploadIcon className="size-6" />,
        key: "mediaLibrary",
        path: paths.libraryMedia,
      },
      {
        icon: <DocIcon className="size-6" />,
        key: "documents",
        path: paths.libraryDocuments,
      },
      {
        icon: <BrushIcon className="size-6" />,
        key: "imageTools",
        path: paths.libraryImageTools,
      },
      {
        icon: <MicrophoneIcon className="size-6" />,
        key: "voices",
        path: paths.libraryVoices,
      },
      {
        icon: <SoundIcon className="size-6" />,
        key: "soundEffects",
        path: paths.librarySoundEffects,
      },
    ],
  },
  {
    key: "ai",
    items: [
      {
        icon: <SparkIcon className="size-6" />,
        key: "skills",
        path: paths.librarySkills,
      },
      {
        icon: <BrainIcon className="size-6" />,
        key: "training",
        path: paths.libraryTraining,
      },
    ],
  },
  {
    key: "demo",
    items: [
      {
        icon: <PlayIcon className="size-6" />,
        key: "swarmTest",
        path: paths.librarySwarmTest,
      },
    ],
  },
  {
    key: "system",
    items: [
      {
        icon: <GearIcon className="size-6" />,
        key: "settings",
        path: paths.settings,
      },
      {
        icon: <DatabaseIcon className="size-6" />,
        key: "databaseAdmin",
        path: paths.databaseAdmin,
        adminOnly: true,
      },
    ],
  },
];
