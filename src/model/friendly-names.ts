// Canonical → friendly translation. Verbatim from desktop friendly_names.cpp.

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
  aqua:    'cyan',
  navy:    'dark blue',
  blue:    'blue',
  purple:  'dark purple',
  fuchsia: 'pink',
};

export function friendlyName(canonical: string): string {
  return TABLE[canonical.toLowerCase()] ?? canonical;
}
