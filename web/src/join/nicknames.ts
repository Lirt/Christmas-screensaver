/** Fun Christmas / IT nicknames for the dice button. All 2-16 chars of letters, digits, space and - _ . & */
export const FUN_NICKNAMES = [
  'Byte Elf', 'Rudolf.js', 'Jingle Bash', 'Tinsel Tom', 'Gingerbyte', 'Sparkly Mitten', 'Jolly Pinecone',
  'Captain Cocoa', 'Frosty Sock', 'Sleepy Reindeer', 'Snowy Owl', 'Merge Elf', 'Santa Claws', 'Null Pointer',
  'Candy Cane', 'Git Gnome', 'Elf on a Shelf', 'Pixel Elves', 'Snow Bug', 'Tinsel Bash', 'Bit Snowman',
  'Reindeer.exe', 'Cocoa Cache', 'Holly Stack', 'Jingle Bells.py', 'Mistletoe', 'Deploy Claus', 'Elf Ops',
  'Frost Byte', 'Yule Log', 'Rebase Rudolf', 'Cookie Crumbs', 'Sled Dev', 'Glitter Git', 'North Pole.js',
  'Snowflake_42', 'Wreath & Co', 'Ho Ho Hotfix', 'Tiny Tinsel', 'Mug of Cocoa', 'Sugar Plum', 'Lint Elf',
];

/** A random nickname, never the one already in the field. */
export function randomNickname(current = ''): string {
  const pool = FUN_NICKNAMES.filter((n) => n.toLowerCase() !== current.trim().toLowerCase());
  return pool[Math.floor(Math.random() * pool.length)] ?? FUN_NICKNAMES[0]!;
}
