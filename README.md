# 🎨 Grid Coloring Book

Make color-by-coordinates puzzle worksheets, the kind where a small human
(or a large one, no judgment) fills in `B7` with red until a picture quietly
appears. Pixel art, but make it *homework*.

It runs in your browser, lives on your own machine, and asks the internet for
absolutely nothing.

---

## The big idea (a.k.a. sneaky learning)

Here's the whole loop:

1. **🖥️ Draw a picture in the app.** You (the grown-up, or whichever older
   sibling got volunteered) pixel out a little picture on the grid: a cat, a
   rocket, a slightly menacing duck, a house with one too many windows. Whatever
   fits in the squares.
2. **🖨️ Print it as a puzzle.** Hit print and out comes a blank grid with a
   color key: "row 3, column B → blue", and so on. No picture, just coordinates
   and instructions. The reveal is the reward.
3. **🖍️ Hand it to a kid with a box of crayons.** They hunt down each square by
   its letter-and-number address, color it in, and watch the picture slowly
   emerge under their own hands.

And while they think they're just coloring, they're quietly drilling:

- **Letters:** columns are `A, B, C…` (then `AA, AB…` once you get ambitious).
- **Numbers:** rows are `1, 2, 3…`, counted and matched.
- **Coordinates:** "find where column `D` meets row `7`" is literally reading a
  grid reference, the same skill behind maps, spreadsheets, chess, and battleship.
- **Patience & fine motor skills:** staying inside the lines, one square at a time.

Education smuggled inside a coloring book. The kid gets a picture; you get a
small person who can read a grid. Everybody wins.

---

## The story behind

I have kids of my own. One of them saw such a coloring puzzle in the internet and
asked me to print it.
I made one step further and vibe-coded an editor. I didn't touch a single line of
code myself here, so don't blame me for bad code.
It's extremely minimalistic, and it only has the features I needed. Ugly, but my
kids love it. If you need anything more, feel free to fork and tell any friendly
AI to make it better!

---

## Get it running

```bash
npm install      # fetch the bits
npm run dev      # open http://localhost:5173 and start coloring
```

---

## How to color

Pick a crayon from the palette, then attack the grid:

| Tool | Does the thing | Key |
|------|----------------|-----|
| 🖌 **Paint** | click & drag to lay down color | `B` |
| 🧽 **Erase** | un-color your regrets | `E` |
| 🪣 **Bucket** | flood-fill a whole region | `G` |
| 💧 **Eyedropper** | steal a color already on the grid | `I` |

**Handy moves:**
- **Right-click** (or **long-press** on touch) paints with the eraser, so you can fix mistakes without switching tools.
- **Big grid bigger than the screen?** It scrolls. Drag with the **middle mouse button**, or **two fingers** on a touchscreen, to slide the canvas around.
- `Ctrl/⌘ + Z` / `Ctrl/⌘ + Y`: undo and redo.

There are **16 friendly crayons** by default (red, blue-green, "dark purple"…),
but you can add your own colors too.

---

## Getting your art out

- 🖨 **Print worksheet:** a clean, kid-proof color-by-coordinates page.
- 📄 **Export PDF:** the same page, but as a file you can email or stash.
- 🖼 **Export PNG:** the finished picture, no grid lines, no headers.
- 💾 **Export `.gcp`:** the project file. Plain, round-trips losslessly, and easy
  to carry between machines.

Your work auto-saves in the browser as you go, so there's no save-button anxiety.

---

## "Where's the database / cloud / account?"

There isn't one, and that's the point. Drawings live in your browser's local
storage on the machine running it. No sign-up, no telemetry, no account, no
surprise newsletter. Just crayons.

---

## License

Public domain. See [LICENSE](LICENSE) — it's [The Unlicense](https://unlicense.org/),
which is a fancy way of saying:

> Do whatever you want. Copy it, sell it, print it on a mug, teach a robot to
> color with it. No permission needed, no attribution required, no warranty of
> any kind. Have fun.
