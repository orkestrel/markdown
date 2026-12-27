# Task

Which list items are task items, how the checkbox of each one is written, and what an `input` of raw HTML becomes.

## Reading

- A row is one rule. Its condition columns are checks on a subject, a blank cell is no check, and the row matches when every check is met.
- A check is `x`, `not x`, `a | b`, `none a | b`, `> 5`, `< 5`, `>= 5`, `<= 5`, `5..10`, or `outside 5..10`. Inside a table, write the bar as `\|`.
- Its outcome columns are what it concludes, one value a cell. Every row that matches speaks, and no two say different things of one subject.
- A state of `holds` is true of the library today and is verified against real `parseMarkdown`, `htmlToMarkdown`, `renderMarkdownHTML`, and `renderMarkdown` calls over the full product of the axes of each table.
- The rules come from GitHub Flavored Markdown 0.29 section 5.3. An `html` of `open` or `marked` needs a release of `@orkestrel/html` whose `sanitize` keeps a checkbox.

## Axes

| column  | part      | from                                                                                                                                                 |
| ------- | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| door    | condition | `TASK_AXES.door`: the reader that takes the source; `raw` is Markdown that holds an `input` of raw HTML                                              |
| marker  | condition | `TASK_AXES.marker`: `[ ]`, `[x]`, `[X]`, a marker with no content, one with no white space after it, or an escaped one; from HTML, an `input`        |
| list    | condition | `TASK_AXES.list`: the kind of the list                                                                                                               |
| first   | condition | `TASK_AXES.first`: the first block of the item, which holds the marker                                                                               |
| shape   | condition | `TASK_AXES.shape`: whether the item ends there, or holds a paragraph or a list after it                                                              |
| raw     | condition | `TASK_RAW_AXES.raw`: the element that the author writes as raw HTML                                                                                  |
| stand   | condition | `TASK_RAW_AXES.stand`: on a line of its own, in a paragraph, in an item, or after the marker of a task item                                          |
| checked | outcome   | `yes` when an item holds `true`, `no` when it holds `false`, or `absent`                                                                             |
| html    | outcome   | `open` or `marked` when the one `input` of the page is exactly the open or the checked box, `several` when it holds two, or `absent` with no `input` |
| inside  | outcome   | the element that opens with the box and one space, or `absent`                                                                                       |
| written | outcome   | `open` for `[ ]` or `marked` for `[x]` before the words written back, or `absent`                                                                    |
| escaped | outcome   | `yes` when the page holds the raw HTML as text, or `no`                                                                                              |
| equal   | outcome   | `yes` when the Markdown written back parses to an equal tree, or `no`                                                                                |

## Task items

Which item takes a marker.

| id      | door             | marker                             | list                | first             | shape           | checked | html   | inside | written | equal | why                                                                                               | state | today |
| ------- | ---------------- | ---------------------------------- | ------------------- | ----------------- | --------------- | ------- | ------ | ------ | ------- | ----- | ------------------------------------------------------------------------------------------------- | ----- | ----- |
| task-1  | markdown \| html | open                               |                     | paragraph \| list |                 | no      | open   |        | open    |       | A space between the brackets is an open item.                                                     | holds |       |
| task-2  | markdown \| html | checked \| upper                   |                     | paragraph \| list |                 | yes     | marked |        | marked  |       | The letter in either case is a checked item, written back in lower case.                          | holds |       |
| task-3  | markdown         | glued                              |                     |                   |                 | absent  | absent | absent | absent  |       | White space stands between the marker and the content.                                            | holds |       |
| task-4  | html             | glued                              |                     | paragraph \| list |                 | yes     | marked |        | marked  |       | An `input` ends itself, so the words can touch it.                                                | holds |       |
| task-5  | markdown         | empty                              |                     |                   |                 | absent  | absent | absent | absent  |       | A marker with no content after it is text.                                                        | holds |       |
| task-17 | html             | empty                              |                     | paragraph \| list |                 | absent  | marked | absent | absent  |       | A box with no words marks no item, so it stays a box of raw HTML.                                 | holds |       |
| task-6  | markdown \| html | escaped                            |                     |                   |                 | absent  | absent | absent | absent  |       | An escaped bracket is text, and so are brackets that HTML writes.                                 | holds |       |
| task-7  | markdown         |                                    |                     | heading \| fence  |                 | absent  | absent | absent | absent  |       | The first block of a task item is a paragraph.                                                    | holds |       |
| task-18 | html             |                                    |                     | fence             |                 | absent  | absent | absent | absent  |       | A code block holds text alone.                                                                    | holds |       |
| task-19 | html             | open                               |                     | heading           |                 | absent  | open   | absent | absent  |       | A box in a heading marks no item, so it stays a box of raw HTML.                                  | holds |       |
| task-20 | html             | checked \| upper \| empty \| glued |                     | heading           |                 | absent  | marked | absent | absent  |       | A box in a heading marks no item, so it stays a box of raw HTML.                                  | holds |       |
| task-8  | markdown \| html | none empty \| glued \| escaped     |                     | paragraph         | tight           |         |        | li     |         |       | An item that holds one paragraph writes its content without a `p`.                                | holds |       |
| task-9  | markdown         | none empty \| glued \| escaped     |                     | paragraph         | loose \| nested |         |        | p      |         |       | A blank line in the item makes the list loose, so the box stands in the first `p`.                | holds |       |
| task-21 | html             | none empty \| glued \| escaped     |                     | paragraph         | loose           |         |        | p      |         |       | An item of two paragraphs is loose, so the box stands in the first `p`.                           | holds |       |
| task-22 | html             | none empty \| glued \| escaped     |                     | paragraph         | nested          |         |        | li     |         |       | An item with no `p` is tight, so the box stands in the `li`.                                      | holds |       |
| task-10 | markdown \| html | none empty \| glued \| escaped     |                     | list              |                 |         |        | li     |         |       | The inner item takes the marker, and it holds one paragraph.                                      | holds |       |
| task-11 | html             | glued                              |                     | paragraph         | tight           |         |        | li     |         |       | The box stands where a separated one stands.                                                      | holds |       |
| task-12 | html             | glued                              |                     | paragraph         | loose           |         |        | p      |         |       | The box stands where a separated one stands.                                                      | holds |       |
| task-23 | html             | glued                              |                     | paragraph         | nested          |         |        | li     |         |       | The box stands where a separated one stands.                                                      | holds |       |
| task-13 | html             | glued                              |                     | list              |                 |         |        | li     |         |       | The box stands where a separated one stands.                                                      | holds |       |
| task-14 | markdown \| html |                                    | bulleted \| ordered |                   |                 |         |        |        |         | yes   | The writer puts the marker before the content and escapes literal brackets, in each kind of list. | holds |       |

## Raw HTML

What an `input` that the author writes as raw HTML becomes.

| id      | door | raw              | stand                     | checked | html    | escaped | equal | why                                                                                   | state | today |
| ------- | ---- | ---------------- | ------------------------- | ------- | ------- | ------- | ----- | ------------------------------------------------------------------------------------- | ----- | ----- |
| task-15 | raw  | text             | line \| paragraph \| item | absent  | absent  | yes     | yes   | A field that is no checkbox shows as text.                                            | holds |       |
| task-24 | raw  | checkbox         | line \| paragraph \| item | absent  | open    | no      | yes   | A raw checkbox is a real box, written disabled, and marks no item.                    | holds |       |
| task-25 | raw  | form             | line \| item              | absent  | absent  | yes     | yes   | A raw block that names a form shows as text.                                          | holds |       |
| task-26 | raw  | form             | paragraph                 | absent  | marked  | no      | yes   | In a line each tag stands alone, so the form shows as text and the box is a real one. | holds |       |
| task-16 | raw  | text             | task                      | yes     | marked  | yes     | yes   | The marker gives the one box of the item, and the field shows as text.                | holds |       |
| task-27 | raw  | checkbox \| form | task                      | yes     | several | no      | yes   | The marker gives the box of the item, and the raw checkbox after it is a second one.  | holds |       |
