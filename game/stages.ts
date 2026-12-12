// The 10 stages of difficulty, five difficulties each: what each one hides and asks for.

export const STAGES: [stage: string, about: string, steps: string[]][] = [
  ['Copyist', 'Type the code exactly as shown.', ['up to 3 lines', 'up to 5 lines', 'up to 8 lines', 'up to 12 lines', 'up to 20 lines']],
  [
    'Gap filler',
    'Find the missing words inside a line.',
    ['one blank, with a hint', 'one blank, no hint', 'two blanks', 'three blanks', 'four blanks'],
  ],
  [
    'Line writer',
    'Write whole lines that have been taken out.',
    ['one line, with a hint', 'one line, no hint', 'two lines', 'three lines', 'four lines'],
  ],
  [
    'Block builder',
    'Write a run of missing lines.',
    ['a block of 5 lines', 'a block of 7 lines', 'a block of 9 lines', 'a block of 12 lines', 'two separate blocks'],
  ],
  [
    'Decision maker',
    'Work out what the code should check.',
    [
      'one condition',
      'both sides of a decision',
      'every condition in a function',
      'the error handling',
      'every condition and the error handling',
    ],
  ],
  [
    'Function writer',
    'Write a function from its first line and a description.',
    ['up to 8 lines', 'up to 12 lines', 'up to 18 lines', 'up to 25 lines', 'up to 35 lines'],
  ],
  [
    'Test reader',
    'Write a function with only its failing tests as a guide.',
    ['one test', 'two tests', 'three tests', 'five tests', 'a full set of tests'],
  ],
  [
    'Module maker',
    'Write a whole file from its failing tests.',
    ['two functions', 'three functions', 'four functions', 'functions that share data', 'a file other code relies on'],
  ],
  [
    'Engineer',
    'Write the tests as well as the code.',
    [
      'one test and its code',
      'a function and its tests',
      'a function, its tests and its edge cases',
      'a file and its tests',
      'a fix, starting from a bug report',
    ],
  ],
  [
    'Architect',
    'Start from the requirement alone.',
    ['a small change', 'a new function', 'a new file', 'a change across several files', 'a whole feature, start to finish'],
  ],
];
