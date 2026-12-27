import React, { useSyncExternalStore } from 'react';
import SvgIcon, { SvgIconProps } from '@mui/material/SvgIcon';
import type { SxProps, Theme } from '@mui/material/styles';
import { STORAGE_KEYS } from "../constants";

type IconProps = SvgIconProps & {
  sx?: SxProps<Theme>;
};

function iconStyleSubscribe(cb: () => void) {
  window.addEventListener("settings-changed", cb);
  return () => window.removeEventListener("settings-changed", cb);
}

function getIconStyleSnapshot() {
  try {
    return localStorage.getItem(STORAGE_KEYS.ICON_STYLE) || "fill";
  } catch {
    return "fill";
  }
}

export function createPhosphorIcon(PhosphorComponent: React.ElementType): React.FC<IconProps> {
  return (props) => {
    const iconStyle = useSyncExternalStore(iconStyleSubscribe, getIconStyleSnapshot);
    return (
      <SvgIcon component={PhosphorComponent} weight={iconStyle} inheritViewBox {...props} />
    );
  };
}
