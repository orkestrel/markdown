# Strike

Which tilde runs and which HTML elements give struck text, which words each one strikes, and whether the Markdown written back parses to an equal tree.

## Reading

- A row is one rule. Its condition columns are checks on a subject, a blank cell is no check, and the row matches when every check is met.
- A check is `x`, `not x`, `a | b`, `none a | b`, `> 5`, `< 5`, `>= 5`, `<= 5`, `5..10`, or `outside 5..10`. Inside a table, write the bar as `\|`.
- Its outcome columns are what it concludes, one value a cell. Every row that matches speaks, and no two say different things of one subject.
- A state of `holds` is true of the library today and is verified against real `parseMarkdown`, `htmlToMarkdown`, and `renderMarkdown` calls over the full product of the axes.
- The rules come from GitHub Flavored Markdown 0.29 section 6.5 and from the delimiter runs of section 6.4.

## Axes

| column  | part      | from                                                                                                               |
| ------- | --------- | ------------------------------------------------------------------------------------------------------------------ |
| run     | condition | `STRIKE_AXES.run`: tildes of the opener and the closer; from HTML, `s`, `del`, `strike`, and an `s` inside a `del` |
| flank   | condition | `STRIKE_AXES.flank`: what stands on the two sides of the markers                                                   |
| beside  | condition | `STRIKE_AXES.beside`: the construct that meets the struck text                                                     |
| door    | condition | `STRIKE_AXES.door`: the reader that takes the source                                                               |
| element | outcome   | `strike` when the tree holds one struck node, or `text` when it holds none                                         |
| words   | outcome   | the words the struck node holds, or `absent`                                                                       |
| equal   | outcome   | `yes` when the Markdown written back parses to an equal tree, or `no`                                              |

## Tilde runs

How the length, the flanks, and the neighbors of a run decide whether it strikes.

| id       | run             | flank                | beside                                                     | door     | element | words      | equal | why                                                                                      | state | today |
| -------- | --------------- | -------------------- | ---------------------------------------------------------- | -------- | ------- | ---------- | ----- | ---------------------------------------------------------------------------------------- | ----- | ----- |
| strike-1 | three \| uneven |                      |                                                            | markdown | text    | absent     |       | A run of three tildes is text, and a closer pairs only with an opener of its own length. | holds |       |
| strike-2 |                 | spaced               |                                                            | markdown | text    | absent     |       | A run beside white space on its inner side neither opens nor closes.                     | holds |       |
| strike-3 |                 |                      | escaped                                                    | markdown | text    | absent     |       | A backslash before each tilde keeps it literal.                                          | holds |       |
| strike-4 |                 | intraword            | emphasisInside \| code \| link                             | markdown | text    | absent     |       | A run between a letter and punctuation neither opens nor closes, as for an asterisk.     | holds |       |
| strike-5 | one \| two      | closed \| punctuated | plain \| emphasisInside \| emphasisOutside \| code \| link | markdown | strike  | late       |       | One or two tildes on each side strike the words between them.                            | holds |       |
| strike-6 | one \| two      | intraword            | plain \| emphasisOutside                                   | markdown | strike  | late       |       | A tilde run opens and closes inside a word, as an asterisk does.                         | holds |       |
| strike-7 | one \| two      | not spaced           | crossed                                                    | markdown | strike  | late *load |       | The first closer wins, so an asterisk opened inside and closed outside stays text.       | holds |       |
| strike-8 |                 |                      |                                                            | markdown |         |            | yes   | The writer escapes each literal tilde and writes each struck node with its own markers.  | holds |       |

## HTML elements

How `del`, `s`, and `strike` elements give struck text.

| id        | run | flank         | beside                                                     | door | element | words     | equal | why                                                                                         | state | today |
| --------- | --- | ------------- | ---------------------------------------------------------- | ---- | ------- | --------- | ----- | ------------------------------------------------------------------------------------------- | ----- | ----- |
| strike-9  |     |               | plain \| emphasisInside \| emphasisOutside \| code \| link | html | strike  | late      |       | Each of the three elements strikes its words, and one directly inside another adds no node. | holds |       |
| strike-10 |     |               | crossed                                                    | html | strike  | late load |       | The HTML reader closes the inner element with the outer one.                                | holds |       |
| strike-11 |     |               | escaped                                                    | html | strike  | ~late~    |       | A tilde of HTML text is literal.                                                            | holds |       |
| strike-12 |     | not intraword |                                                            | html |         |           | yes   | The padding of an element moves outside the markers, so the markers flank.                  | holds |       |
| strike-13 |     | intraword     |                                                            | html |         |           | yes   | A letter becomes a character reference where only punctuation lets a marker flank.          | holds |       |
