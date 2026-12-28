import React from 'react';

/** Shows a category's colour beside its name in a dropdown. Browsers without styled dropdowns ignore it. */
export const optionDot = (color: string) => ({ '--dot': color }) as React.CSSProperties;
