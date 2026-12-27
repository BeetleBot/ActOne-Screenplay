import React from 'react';
import SvgIcon, { SvgIconProps } from '@mui/material/SvgIcon';
import type { SxProps, Theme } from '@mui/material/styles';
import {
  ClipboardText, PlusCircle, Archive, ArrowCircleDown, ArrowDown, ArrowUp, ArrowLeft, ArrowsLeftRight,
  ChartBar, BookmarkSimple, Bug, Check, CheckCircle, CaretRight, X,
  Copy, Scissors, Checks, Download, Trophy,
  MagnifyingGlass, TextB, TextItalic, ListBullets, TextUnderline,
  CornersOut, ClockCounterClockwise, Info, CaretDown, Tag,
  GitMerge, DotsThreeVertical, FilePlus, ArrowSquareOut, User, Play, MusicNote,
  Circle, ArrowCounterClockwise, FloppyDisk, Stop, TextT, Timer, Faders,
  Sidebar, MagnifyingGlassPlus, MagnifyingGlassMinus, Camera, CheckSquareOffset,
  Garage, Command, DotsThree, DotsSix, Books, Pencil, KeyReturn,
  SquaresFour, FolderStar, TreeStructure, Rows, ListMagnifyingGlass, GoogleLogo, FolderSimplePlus,
  Minus, ChatDots, PaperPlaneRight, Pause, Eye
} from '@phosphor-icons/react';
import { createPhosphorIcon, useIconStyle } from "./iconFactory";
export * from "./WelcomeIcons";

type IconProps = SvgIconProps & {
  sx?: SxProps<Theme>;
};

export const EyeIcon = createPhosphorIcon(Eye);
export const AssignmentIcon = createPhosphorIcon(ClipboardText);
export const AddCircleIcon = createPhosphorIcon(PlusCircle);
export const ArchiveIcon = createPhosphorIcon(Archive);
export const ArrowCircleDownIcon = createPhosphorIcon(ArrowCircleDown);
export const SwapDraftsIcon = createPhosphorIcon(ArrowsLeftRight);
export const ArrowBackIcon = createPhosphorIcon(ArrowLeft);
export const ArrowDownwardIcon = createPhosphorIcon(ArrowDown);
export const ArrowUpwardIcon = createPhosphorIcon(ArrowUp);
export const BarChartIcon = createPhosphorIcon(ChartBar);
export const BookmarkIcon = createPhosphorIcon(BookmarkSimple);
export const BugReportIcon = createPhosphorIcon(Bug);
export const CheckIcon = createPhosphorIcon(Check);
export const CheckCircleIcon = createPhosphorIcon(CheckCircle);
export const ChevronRightIcon = createPhosphorIcon(CaretRight);
export const CloseIcon = createPhosphorIcon(X);
export const ClearIcon = CloseIcon;
export const ContentCopyIcon = createPhosphorIcon(Copy);
export const ContentCutIcon = createPhosphorIcon(Scissors);
export const DoneAllIcon = createPhosphorIcon(Checks);
export const DownloadIcon = createPhosphorIcon(Download);
export const EmojiEventsIcon = createPhosphorIcon(Trophy);
export const FileDownloadIcon = DownloadIcon;
export const FindReplaceIcon = createPhosphorIcon(MagnifyingGlass);
export const FormatBoldIcon = createPhosphorIcon(TextB);
export const FormatItalicIcon = createPhosphorIcon(TextItalic);
export const FormatListBulletedIcon = createPhosphorIcon(ListBullets);
export const FormatUnderlinedIcon = createPhosphorIcon(TextUnderline);
export const FullscreenIcon = createPhosphorIcon(CornersOut);
export const HistoryIcon = createPhosphorIcon(ClockCounterClockwise);
export const InfoOutlinedIcon = createPhosphorIcon(Info);
export const KeyboardArrowDownIcon = createPhosphorIcon(CaretDown);
export const LocalOfferIcon = createPhosphorIcon(Tag);
export const MergeTypeIcon = createPhosphorIcon(GitMerge);
export const MoreVertIcon = createPhosphorIcon(DotsThreeVertical);
export const NoteAddIcon = createPhosphorIcon(FilePlus);
export const OpenInNewIcon = createPhosphorIcon(ArrowSquareOut);
export const PersonIcon = createPhosphorIcon(User);
export const PlayArrowIcon = createPhosphorIcon(Play);
export const MusicNoteIcon = createPhosphorIcon(MusicNote);
export const RadioButtonUncheckedIcon = createPhosphorIcon(Circle);
export const RestartAltIcon = createPhosphorIcon(ArrowCounterClockwise);
export const SaveIcon = createPhosphorIcon(FloppyDisk);
export const SearchIcon = createPhosphorIcon(MagnifyingGlass);
export const PauseIcon = createPhosphorIcon(Pause);
export const StopIcon = createPhosphorIcon(Stop);
export const TaskAltIcon = createPhosphorIcon(CheckCircle);
export const TextFieldsIcon = createPhosphorIcon(TextT);
export const TimerIcon = createPhosphorIcon(Timer);
export const TuneIcon = createPhosphorIcon(Faders);
export const ViewSidebarIcon = createPhosphorIcon(Sidebar);
export const ZoomInIcon = createPhosphorIcon(MagnifyingGlassPlus);
export const ZoomOutIcon = createPhosphorIcon(MagnifyingGlassMinus);
export const CameraIcon = createPhosphorIcon(Camera);
export const AssignmentAddIcon = createPhosphorIcon(ClipboardText);
export const AddNotesIcon = createPhosphorIcon(FilePlus);
export const BeenhereIcon = createPhosphorIcon(CheckSquareOffset);
export const GarageIcon = createPhosphorIcon(Garage);
export const ViewAgendaIcon = createPhosphorIcon(Rows);
export const ActionKeyIcon = createPhosphorIcon(Command);
export const KeyboardShortcutsIcon = createPhosphorIcon(KeyReturn);
export const MoreHorizIcon = createPhosphorIcon(DotsThree);
export const DragHandleIcon = createPhosphorIcon(DotsSix);
export const LibraryBooksIcon = createPhosphorIcon(Books);
export const EditIcon = createPhosphorIcon(Pencil);
export const Dashboard2AddIcon = createPhosphorIcon(SquaresFour);
export const CombineColumnsIcon = createPhosphorIcon(TreeStructure);
export const FolderSpecialIcon = createPhosphorIcon(FolderStar);
export const ListMagnifyingGlassIcon = createPhosphorIcon(ListMagnifyingGlass);
export const GoogleLogoIcon = createPhosphorIcon(GoogleLogo);
export const FolderSimplePlusIcon = createPhosphorIcon(FolderSimplePlus);
export const MinimizeIcon = createPhosphorIcon(Minus);
export const ChatDotsIcon = createPhosphorIcon(ChatDots);
export const SendIcon = createPhosphorIcon(PaperPlaneRight);

export const RobotIcon: React.FC<IconProps> = (props) => {
  return (
    <SvgIcon viewBox="0 0 256 256" {...props}>
      <path d="M200,48H136V16a8,8,0,0,0-16,0V48H56A32.03635,32.03635,0,0,0,24,80V192a32.03635,32.03635,0,0,0,32,32H200a32.03635,32.03635,0,0,0,32-32V80A32.03635,32.03635,0,0,0,200,48ZM72,108a12,12,0,1,1,12,12A12,12,0,0,1,72,108Zm28,76H92a16,16,0,0,1,0-32h8Zm40,0H116V152h24Zm24,0h-8V152h8a16,16,0,0,1,0,32Zm8-64a12,12,0,1,1,12-12A12,12,0,0,1,172,120Z" />
    </SvgIcon>
  );
};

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
  const iconStyle = useIconStyle();
  const maskId = React.useId();

  if (iconStyle === "fill") {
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
  }

  return (
    <SvgIcon viewBox="0 0 256 256" fill="none" {...props}>
      {iconStyle === "duotone" && (
        <path
          d="M128,40H216a16,16,0,0,1,16,16V200a16,16,0,0,1-16,16H128Z"
          fill="currentColor"
          opacity="0.2"
        />
      )}
      <rect
        x="24"
        y="40"
        width="208"
        height="176"
        rx="16"
        fill="none"
        stroke="currentColor"
        strokeWidth="16"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line x1="128" y1="40" x2="128" y2="216" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
      <line x1="56" y1="128" x2="100" y2="128" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
      <line x1="156" y1="128" x2="200" y2="128" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
      <line x1="178" y1="106" x2="178" y2="150" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
    </SvgIcon>
  );
};

export const RevisionIcon: React.FC<IconProps> = (props) => {
  const iconStyle = useIconStyle();
  const maskId = React.useId();

  if (iconStyle === "fill") {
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
  }

  return (
    <SvgIcon viewBox="0 0 256 256" fill="none" {...props}>
      {iconStyle === "duotone" && (
        <rect x="44" y="32" width="168" height="192" rx="16" fill="currentColor" opacity="0.2" />
      )}
      <rect
        x="44"
        y="32"
        width="168"
        height="192"
        rx="16"
        fill="none"
        stroke="currentColor"
        strokeWidth="16"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line x1="84" y1="88" x2="148" y2="88" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
      <line x1="84" y1="124" x2="132" y2="124" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
      <path
        d="M196,172a32,32,0,1,1-9.37-22.63"
        fill="none"
        stroke="currentColor"
        strokeWidth="16"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <polyline
        points="196 128 196 152 172 152"
        fill="none"
        stroke="currentColor"
        strokeWidth="16"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </SvgIcon>
  );
};

export const BreakdownsIcon: React.FC<IconProps> = (props) => {
  const iconStyle = useIconStyle();
  const maskId = React.useId();

  if (iconStyle === "fill") {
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
  }

  return (
    <SvgIcon viewBox="0 0 256 256" fill="none" {...props}>
      {iconStyle === "duotone" && (
        <>
          <path
            d="M28,56A16,16,0,0,1,44,40H212a16,16,0,0,1,16,16V92H28Z"
            fill="currentColor"
            opacity="0.2"
          />
          <path
            d="M28,92H92V216H44a16,16,0,0,1-16-16Z"
            fill="currentColor"
            opacity="0.2"
          />
        </>
      )}
      <rect
        x="28"
        y="40"
        width="200"
        height="176"
        rx="16"
        fill="none"
        stroke="currentColor"
        strokeWidth="16"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <line x1="28" y1="92" x2="228" y2="92" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
      <line x1="92" y1="92" x2="92" y2="216" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
      <line x1="92" y1="154" x2="228" y2="154" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
      <line x1="56" y1="66" x2="128" y2="66" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
      <line x1="120" y1="123" x2="196" y2="123" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
      <line x1="120" y1="185" x2="180" y2="185" stroke="currentColor" strokeWidth="16" strokeLinecap="round" />
    </SvgIcon>
  );
};
