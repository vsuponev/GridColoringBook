// Canonical → kid-friendly translation. Originally lifted from desktop
// friendly_names.cpp; one entry diverges (aqua → "light blue" instead of
// "cyan") because "cyan" isn't in a young child's color vocabulary, and
// "light blue" completes a consistent dark/mid/light triple with navy/blue.

const TABLE: Record<string, string> = {
  black:   'black',
  white:   'white',
  gray:    'gray',
  silver:  'light gray',
  maroon:  'dark red',
  red:     'red',
  olive:   'dark yellow',
  yellow:  'yellow',
  green:   'dark green',
  lime:    'green',
  teal:    'blue-green',
  aqua:    'light blue',
  navy:    'dark blue',
  blue:    'blue',
  purple:  'dark purple',
  fuchsia: 'pink',
};

export function friendlyName(canonical: string): string {
  return TABLE[canonical.toLowerCase()] ?? canonical;
}
