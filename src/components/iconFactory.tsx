import React from 'react';
import SvgIcon, { type SvgIconProps } from '@mui/material/SvgIcon';

export function createCoolicon(component: React.ElementType): React.FC<SvgIconProps> {
  return (props) => <SvgIcon component={component} inheritViewBox size="1em" {...props} />;
}
