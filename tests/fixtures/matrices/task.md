# Task

Which list items are task items, how the checkbox of each one is written, and what an `input` of raw HTML becomes.

## Reading

- A row is one rule. Its condition columns are checks on a subject, a blank cell is no check, and the row matches when every check is met.
- A check is `x`, `not x`, `a | b`, `none a | b`, `> 5`, `< 5`, `>= 5`, `<= 5`, `5..10`, or `outside 5..10`. Inside a table, write the bar as `\|`.
- Its outcome columns are what it concludes, one value a cell. Every row that matches speaks, and no two say different things of one subject.
- A state of `holds` is true of the library today and is verified against real `parseMarkdown`, `htmlToMarkdown`, `renderMarkdownHTML`, and `renderMarkdown` calls over the full product of the axes of each table.
- The rules come from GitHub Flavored Markdown 0.29 section 5.3. An `html` of `open` or `marked` needs a release of `@orkestrel/html` whose `sanitize` keeps a checkbox.

## Axes

| column  | part      | from                                                                                                                                          |
| ------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| door    | condition | `TASK_AXES.door`: the reader that takes the source; `raw` is Markdown that holds an `input` of raw HTML                                       |
| marker  | condition | `TASK_AXES.marker`: `[ ]`, `[x]`, `[X]`, a marker with no content, one with no white space after it, or an escaped one; from HTML, an `input` |
| list    | condition | `TASK_AXES.list`: the kind of the list                                                                                                        |
| first   | condition | `TASK_AXES.first`: the first block of the item, which holds the marker                                                                        |
| shape   | condition | `TASK_AXES.shape`: whether the item ends there, or holds a paragraph or a list after it                                                       |
| raw     | condition | `TASK_RAW_AXES.raw`: the element that the author writes as raw HTML                                                                           |
| stand   | condition | `TASK_RAW_AXES.stand`: on a line of its own, in a paragraph, in an item, or after the marker of a task item                                   |
| checked | outcome   | `yes` when an item holds `true`, `no` when it holds `false`, or `absent`                                                                      |
| html    | outcome   | `open` or `marked` when the one `input` of the page is exactly the open or the checked box, or `absent` with no `input`                       |
| inside  | outcome   | the element that opens with the box and one space, or `absent`                                                                                |
| written | outcome   | `open` for `[ ]` or `marked` for `[x]` before the words written back, or `absent`                                                             |
| escaped | outcome   | `yes` when the page holds the raw HTML as text, or `no`                                                                                       |
| equal   | outcome   | `yes` when the Markdown written back parses to an equal tree, or `no`                                                                         |

## Task items

Which item takes a marker.

| id      | door             | marker                         | list                | first             | shape           | checked | html   | inside | written | equal | why                                                                                               | state | today |
| ------- | ---------------- | ------------------------------ | ------------------- | ----------------- | --------------- | ------- | ------ | ------ | ------- | ----- | ------------------------------------------------------------------------------------------------- | ----- | ----- |
| task-1  | markdown \| html | open                           |                     | paragraph \| list |                 | no      | open   |        | open    |       | A space between the brackets is an open item.                                                     | holds |       |
| task-2  | markdown \| html | checked \| upper               |                     | paragraph \| list |                 | yes     | marked |        | marked  |       | The letter in either case is a checked item, written back in lower case.                          | holds |       |
| task-3  | markdown         | glued                          |                     |                   |                 | absent  | absent | absent | absent  |       | White space stands between the marker and the content.                                            | holds |       |
| task-4  | html             | glued                          |                     | paragraph \| list |                 | yes     | marked |        | marked  |       | An `input` ends itself, so the words can touch it.                                                | holds |       |
| task-5  | markdown \| html | empty                          |                     |                   |                 | absent  | absent | absent | absent  |       | A marker with no content after it is text, and a box with no words gives nothing.                 | holds |       |
| task-6  | markdown \| html | escaped                        |                     |                   |                 | absent  | absent | absent | absent  |       | An escaped bracket is text, and so are brackets that HTML writes.                                 | holds |       |
| task-7  | markdown \| html |                                |                     | heading \| fence  |                 | absent  | absent | absent | absent  |       | The first block of a task item is a paragraph.                                                    | holds |       |
| task-8  | markdown \| html | none empty \| glued \| escaped |                     | paragraph         | tight           |         |        | li     |         |       | An item that holds one paragraph writes its content without a `p`.                                | holds |       |
| task-9  | markdown \| html | none empty \| glued \| escaped |                     | paragraph         | loose \| nested |         |        | p      |         |       | An item of several blocks holds the box in its first `p`.                                         | holds |       |
| task-10 | markdown \| html | none empty \| glued \| escaped |                     | list              |                 |         |        | li     |         |       | The inner item takes the marker, and it holds one paragraph.                                      | holds |       |
| task-11 | html             | glued                          |                     | paragraph         | tight           |         |        | li     |         |       | The box stands where a separated one stands.                                                      | holds |       |
| task-12 | html             | glued                          |                     | paragraph         | loose \| nested |         |        | p      |         |       | The box stands where a separated one stands.                                                      | holds |       |
| task-13 | html             | glued                          |                     | list              |                 |         |        | li     |         |       | The box stands where a separated one stands.                                                      | holds |       |
| task-14 | markdown \| html |                                | bulleted \| ordered |                   |                 |         |        |        |         | yes   | The writer puts the marker before the content and escapes literal brackets, in each kind of list. | holds |       |

## Raw HTML

What an `input` that the author writes as raw HTML becomes.

| id      | door | raw                      | stand                     | checked | html   | escaped | equal | why                                                                             | state | today |
| ------- | ---- | ------------------------ | ------------------------- | ------- | ------ | ------- | ----- | ------------------------------------------------------------------------------- | ----- | ----- |
| task-15 | raw  | checkbox \| text \| form | line \| paragraph \| item | absent  | absent | yes     | yes   | Raw HTML reaches the page as text, whatever its type, so it opens no box.       | holds |       |
| task-16 | raw  | checkbox \| text \| form | task                      | yes     | marked | yes     | yes   | The marker gives the one box of the item, and the raw HTML after it stays text. | holds |       |
