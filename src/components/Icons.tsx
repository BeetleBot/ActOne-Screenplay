import React from 'react';
import SvgIcon, { SvgIconProps } from '@mui/material/SvgIcon';
import type { SxProps, Theme } from '@mui/material/styles';
import * as Coolicons from '@coolicons/react/bulk/sharp';
import { createCoolicon } from './iconFactory';
export * from './WelcomeIcons';

type IconProps = SvgIconProps & { sx?: SxProps<Theme> };

export const EyeIcon = createCoolicon(Coolicons.Eye);
export const FilePdfIcon = createCoolicon(Coolicons.FilePdf);
export const AssignmentIcon = createCoolicon(Coolicons.Clipboard);
export const AddCircleIcon = createCoolicon(Coolicons.CirclePlus);
export const ArchiveIcon = createCoolicon(Coolicons.Archive);
export const ArrowCircleDownIcon = createCoolicon(Coolicons.CircleArrowDown);
export const SwapDraftsIcon = createCoolicon(Coolicons.ArrowLeftRight);
export const ArrowBackIcon = createCoolicon(Coolicons.ArrowLeft);
export const ArrowDownwardIcon = createCoolicon(Coolicons.ArrowDown);
export const ArrowUpwardIcon = createCoolicon(Coolicons.ArrowUp);
export const BarChartIcon = createCoolicon(Coolicons.ChartBarVertical);
export const BookmarkIcon = createCoolicon(Coolicons.Bookmark);
export const BugReportIcon = createCoolicon(Coolicons.Bug);
export const CheckIcon = createCoolicon(Coolicons.Check);
export const CheckCircleIcon = createCoolicon(Coolicons.CircleCheck);
export const ChevronRightIcon = createCoolicon(Coolicons.ChevronRight);
export const CloseIcon = createCoolicon(Coolicons.Close);
export const ContentCopyIcon = createCoolicon(Coolicons.Copy);
export const ContentCutIcon = createCoolicon(Coolicons.Scissors);
export const DoneAllIcon = createCoolicon(Coolicons.CheckAll);
export const DownloadIcon = createCoolicon(Coolicons.Download);
export const FindReplaceIcon = createCoolicon(Coolicons.Replace);
export const FormatBoldIcon = createCoolicon(Coolicons.Bold);
export const FormatItalicIcon = createCoolicon(Coolicons.Italic);
export const FormatListBulletedIcon = createCoolicon(Coolicons.ListUnordered);
export const FormatUnderlinedIcon = createCoolicon(Coolicons.Underline);
export const FullscreenIcon = createCoolicon(Coolicons.Expand);
export const HistoryIcon = createCoolicon(Coolicons.History);
export const InfoOutlinedIcon = createCoolicon(Coolicons.CircleInfo);
export const KeyboardArrowDownIcon = createCoolicon(Coolicons.ChevronDown);
export const LocalOfferIcon = createCoolicon(Coolicons.Tag);
export const MergeTypeIcon = createCoolicon(Coolicons.Merge);
export const MoreVertIcon = createCoolicon(Coolicons.MoreVertical);
export const NoteAddIcon = createCoolicon(Coolicons.FilePlusCorner);
export const OpenInNewIcon = createCoolicon(Coolicons.ExternalLink);
export const PersonIcon = createCoolicon(Coolicons.User);
export const PlayArrowIcon = createCoolicon(Coolicons.Play);
export const MusicNoteIcon = createCoolicon(Coolicons.MusicNote);
export const RadioButtonUncheckedIcon = createCoolicon(Coolicons.Square);
export const RestartAltIcon = createCoolicon(Coolicons.Undo);
export const SaveIcon = createCoolicon(Coolicons.Save);
export const SearchIcon = createCoolicon(Coolicons.Search);
export const PauseIcon = createCoolicon(Coolicons.Pause);
export const StopIcon = createCoolicon(Coolicons.Stop);
export const TaskAltIcon = createCoolicon(Coolicons.CircleCheck);
export const TextFieldsIcon = createCoolicon(Coolicons.Text);
export const TimerIcon = createCoolicon(Coolicons.Timer);
export const TuneIcon = createCoolicon(Coolicons.Slider2);
export const ViewSidebarIcon = createCoolicon(Coolicons.PanelLeft);
export const ZoomInIcon = createCoolicon(Coolicons.ZoomIn);
export const ZoomOutIcon = createCoolicon(Coolicons.ZoomOut);
export const CameraIcon = createCoolicon(Coolicons.Camera);
export const AssignmentAddIcon = createCoolicon(Coolicons.ClipboardPlus);
export const AddNotesIcon = createCoolicon(Coolicons.NotePlusCorner);
export const BeenhereIcon = createCoolicon(Coolicons.ListChecklist);
export const GarageIcon = createCoolicon(Coolicons.Clapperboard);
export const ViewAgendaIcon = createCoolicon(Coolicons.Rows);
export const ActionKeyIcon = createCoolicon(Coolicons.Command);
export const MoreHorizIcon = createCoolicon(Coolicons.MoreHorizontal);
export const DragHandleIcon = createCoolicon(Coolicons.DragVertical);
export const EditIcon = createCoolicon(Coolicons.Pencil);
export const Dashboard2AddIcon = createCoolicon(Coolicons.Grid);
export const FolderSimplePlusIcon = createCoolicon(Coolicons.FolderPlus);
export const MinimizeIcon = createCoolicon(Coolicons.Minus);
export const SendIcon = createCoolicon(Coolicons.PaperPlane);
export const EmojiEventsIcon = createCoolicon(Coolicons.Trophy);
export const FileDownloadIcon = DownloadIcon;

/* ── Faceted Geometric Star Icon for UrAI ── */
export const UrAIIcon: React.FC<IconProps> = (props) => {
  return (
    <SvgIcon viewBox="0 0 24 24" fill="none" {...props}>
      <path
        d="M12 2L14.6 9.4L22 12L14.6 14.6L12 22L9.4 14.6L2 12L9.4 9.4Z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="0.8"
        strokeLinejoin="miter"
      />
    </SvgIcon>
  );
};

export function PinRevisionWindowIcon(props: IconProps) {
  return (
    <SvgIcon viewBox="0 0 24 24" {...props}>
      <path d="M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5"
        fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <path d="m17.1 2.6 4.3 4.3-1.3 1.3-1.2-.4-3 3 .2 2.1-1.1 1.2-2-2-3.8 3.2-.6-.6 3.2-3.8-2-2 1.2-1.1 2.1.2 3-3-.4-1.2Z" />
    </SvgIcon>
  );
}

/* ── Timeline Marker Pin Icon ── */
export const PushPinIcon: React.FC<IconProps> = (props) => {
  return (
    <SvgIcon viewBox="0 0 256 256" {...props}>
      <path d="M136,127.42V232a8,8,0,0,1-16,0V127.42a56,56,0,1,1,16,0Z" />
    </SvgIcon>
  );
};

export const DiffViewerIcon: React.FC<IconProps> = (props) => {
  const maskId = React.useId();

    return (
      <SvgIcon viewBox="0 0 256 256" {...props}>
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width="256" height="256" fill="white" />
            <line x1="128" y1="40" x2="128" y2="216" stroke="black" strokeWidth="16" />
            <line x1="56" y1="128" x2="100" y2="128" stroke="black" strokeWidth="16" strokeLinecap="round" />
            <line x1="156" y1="128" x2="200" y2="128" stroke="black" strokeWidth="16" strokeLinecap="round" />
            <line x1="178" y1="106" x2="178" y2="150" stroke="black" strokeWidth="16" strokeLinecap="round" />
          </mask>
        </defs>
        <rect x="24" y="40" width="208" height="176" rx="16" fill="currentColor" mask={`url(#${maskId})`} />
      </SvgIcon>
    );


};

export const RevisionIcon: React.FC<IconProps> = (props) => {
  const maskId = React.useId();

    return (
      <SvgIcon viewBox="0 0 256 256" {...props}>
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width="256" height="256" fill="white" />
            <line x1="84" y1="88" x2="148" y2="88" stroke="black" strokeWidth="16" strokeLinecap="round" />
            <line x1="84" y1="124" x2="132" y2="124" stroke="black" strokeWidth="16" strokeLinecap="round" />
            <path
              d="M196,172a32,32,0,1,1-9.37-22.63"
              fill="none"
              stroke="black"
              strokeWidth="16"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points="196 128 196 152 172 152"
              fill="none"
              stroke="black"
              strokeWidth="16"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </mask>
        </defs>
        <rect x="44" y="32" width="168" height="192" rx="16" fill="currentColor" mask={`url(#${maskId})`} />
      </SvgIcon>
    );


};

export const BreakdownsIcon: React.FC<IconProps> = (props) => {
  const maskId = React.useId();

    return (
      <SvgIcon viewBox="0 0 256 256" {...props}>
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width="256" height="256" fill="white" />
            <line x1="28" y1="92" x2="228" y2="92" stroke="black" strokeWidth="16" />
            <line x1="92" y1="92" x2="92" y2="216" stroke="black" strokeWidth="16" />
            <line x1="92" y1="154" x2="228" y2="154" stroke="black" strokeWidth="16" />
            <line x1="56" y1="66" x2="128" y2="66" stroke="black" strokeWidth="16" strokeLinecap="round" />
            <line x1="120" y1="123" x2="196" y2="123" stroke="black" strokeWidth="16" strokeLinecap="round" />
            <line x1="120" y1="185" x2="180" y2="185" stroke="black" strokeWidth="16" strokeLinecap="round" />
          </mask>
        </defs>
        <rect x="28" y="40" width="200" height="176" rx="16" fill="currentColor" mask={`url(#${maskId})`} />
      </SvgIcon>
    );


};
