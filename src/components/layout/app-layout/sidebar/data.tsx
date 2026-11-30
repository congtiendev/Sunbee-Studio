import {
  BrainIcon,
  BrushIcon,
  ChatIcon,
  DatabaseIcon,
  DocIcon,
  FolderIcon,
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
        icon: <FolderIcon className="size-6" />,
        key: "projects",
        path: paths.projects,
        // A project's detail page and the video studio live under Projects.
        activePaths: [paths.projectDetail, paths.studio],
      },
      {
        icon: <ChatIcon className="size-6" />,
        key: "threadsVideo",
        path: paths.threadsVideo,
        activePaths: [paths.threadsVideoMake],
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
        icon: <SparkIcon className="size-6" />,
        key: "skills",
        path: paths.librarySkills,
      },
      {
        icon: <BrainIcon className="size-6" />,
        key: "training",
        path: paths.libraryTraining,
      },
      {
        icon: <BrushIcon className="size-6" />,
        key: "imageTools",
        path: paths.libraryImageTools,
      },
      {
        icon: <PlayIcon className="size-6" />,
        key: "swarmTest",
        path: paths.librarySwarmTest,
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
