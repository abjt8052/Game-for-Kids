import type { PuzzlePack } from './schema.ts';

/**
 * Offline content. This is what the app plays when there is no network, no
 * content server configured, or the LLM returns something unusable - which,
 * per the Version-0 philosophy, is the state the app has to be excellent in
 * before the Content Engine is ever switched on.
 *
 * Six themed packs of six puzzles each. A session takes five, shuffled, so the
 * same pack does not replay in the same order twice in a row.
 *
 * Every puzzle here is checked against `parsePack()` by the unit tests, so this
 * file cannot drift away from the payload contract.
 */
export const FALLBACK_PACKS: PuzzlePack[] = [
  {
    theme: 'On the Farm',
    puzzles: [
      {
        type: 'identify_object',
        voice_prompt: 'Which one of these gives us milk?',
        correct_answer: { label: 'Cow', icon: '🐄' },
        distractors: [
          { label: 'Chicken', icon: '🐔' },
          { label: 'Tractor', icon: '🚜' },
        ],
      },
      {
        type: 'sequence_logic',
        voice_prompt: 'Look at the pattern. What comes next?',
        sequence: [
          { label: 'Cow', icon: '🐄' },
          { label: 'Pig', icon: '🐖' },
          { label: 'Cow', icon: '🐄' },
        ],
        correct_answer: { label: 'Pig', icon: '🐖' },
        distractors: [
          { label: 'Chicken', icon: '🐔' },
          { label: 'Tractor', icon: '🚜' },
        ],
      },
      {
        type: 'identify_object',
        voice_prompt: 'Which one of these is alive?',
        correct_answer: { label: 'Sheep', icon: '🐑' },
        distractors: [
          { label: 'Barn', icon: '🏠' },
          { label: 'Bucket', icon: '🪣' },
        ],
      },
      {
        type: 'identify_object',
        voice_prompt: 'Which one shows three eggs?',
        correct_answer: { label: 'Three eggs', icon: '🥚🥚🥚' },
        distractors: [
          { label: 'One egg', icon: '🥚' },
          { label: 'Two eggs', icon: '🥚🥚' },
        ],
      },
      {
        type: 'identify_object',
        voice_prompt: 'Which one of these grows in the ground?',
        correct_answer: { label: 'Carrot', icon: '🥕' },
        distractors: [
          { label: 'Duck', icon: '🦆' },
          { label: 'Boot', icon: '👢' },
        ],
      },
      {
        type: 'sequence_logic',
        voice_prompt: 'Look at the pattern. What comes next?',
        sequence: [
          { label: 'Sunflower', icon: '🌻' },
          { label: 'Sunflower', icon: '🌻' },
          { label: 'Apple', icon: '🍎' },
          { label: 'Sunflower', icon: '🌻' },
          { label: 'Sunflower', icon: '🌻' },
        ],
        correct_answer: { label: 'Apple', icon: '🍎' },
        distractors: [
          { label: 'Sunflower', icon: '🌻' },
          { label: 'Bee', icon: '🐝' },
        ],
      },
    ],
  },
  {
    theme: 'Blast Off to Space',
    puzzles: [
      {
        type: 'identify_object',
        voice_prompt: 'Which one of these shines in the night sky?',
        correct_answer: { label: 'Star', icon: '⭐' },
        distractors: [
          { label: 'Shoe', icon: '👟' },
          { label: 'Cake', icon: '🍰' },
        ],
      },
      {
        type: 'sequence_logic',
        voice_prompt: 'Look at the pattern. What comes next?',
        sequence: [
          { label: 'Sun', icon: '☀️' },
          { label: 'Moon', icon: '🌙' },
          { label: 'Sun', icon: '☀️' },
        ],
        correct_answer: { label: 'Moon', icon: '🌙' },
        distractors: [
          { label: 'Star', icon: '⭐' },
          { label: 'Cloud', icon: '☁️' },
        ],
      },
      {
        type: 'identify_object',
        voice_prompt: 'Which one of these can fly all the way to space?',
        correct_answer: { label: 'Rocket', icon: '🚀' },
        distractors: [
          { label: 'Bicycle', icon: '🚲' },
          { label: 'Sailboat', icon: '⛵' },
        ],
      },
      {
        type: 'identify_object',
        voice_prompt: 'Which one shows two stars?',
        correct_answer: { label: 'Two stars', icon: '⭐⭐' },
        distractors: [
          { label: 'One star', icon: '⭐' },
          { label: 'Three stars', icon: '⭐⭐⭐' },
        ],
      },
      {
        type: 'identify_object',
        voice_prompt: 'Which one of these is the planet we live on?',
        correct_answer: { label: 'Earth', icon: '🌍' },
        distractors: [
          { label: 'Hat', icon: '🎩' },
          { label: 'Drum', icon: '🥁' },
        ],
      },
      {
        type: 'sequence_logic',
        voice_prompt: 'Look at the pattern. What comes next?',
        sequence: [
          { label: 'Rocket', icon: '🚀' },
          { label: 'Star', icon: '⭐' },
          { label: 'Rocket', icon: '🚀' },
          { label: 'Star', icon: '⭐' },
        ],
        correct_answer: { label: 'Rocket', icon: '🚀' },
        distractors: [
          { label: 'Star', icon: '⭐' },
          { label: 'Earth', icon: '🌍' },
        ],
      },
    ],
  },
  {
    theme: 'Under the Sea',
    puzzles: [
      {
        type: 'identify_object',
        voice_prompt: 'Which one of these lives in the water?',
        correct_answer: { label: 'Fish', icon: '🐟' },
        distractors: [
          { label: 'Lion', icon: '🦁' },
          { label: 'Truck', icon: '🚚' },
        ],
      },
      {
        type: 'sequence_logic',
        voice_prompt: 'Look at the pattern. What comes next?',
        sequence: [
          { label: 'Fish', icon: '🐠' },
          { label: 'Octopus', icon: '🐙' },
          { label: 'Fish', icon: '🐠' },
        ],
        correct_answer: { label: 'Octopus', icon: '🐙' },
        distractors: [
          { label: 'Crab', icon: '🦀' },
          { label: 'Shell', icon: '🐚' },
        ],
      },
      {
        type: 'identify_object',
        voice_prompt: 'Which one shows three fish?',
        correct_answer: { label: 'Three fish', icon: '🐟🐟🐟' },
        distractors: [
          { label: 'One fish', icon: '🐟' },
          { label: 'Two fish', icon: '🐟🐟' },
        ],
      },
      {
        type: 'identify_object',
        voice_prompt: 'Which one of these is the biggest animal in the sea?',
        correct_answer: { label: 'Whale', icon: '🐳' },
        distractors: [
          { label: 'Crab', icon: '🦀' },
          { label: 'Shrimp', icon: '🦐' },
        ],
      },
      {
        type: 'identify_object',
        voice_prompt: 'Which one of these can swim?',
        correct_answer: { label: 'Turtle', icon: '🐢' },
        distractors: [
          { label: 'Butterfly', icon: '🦋' },
          { label: 'Cactus', icon: '🌵' },
        ],
      },
      {
        type: 'sequence_logic',
        voice_prompt: 'Look at the pattern. What comes next?',
        sequence: [
          { label: 'Wave', icon: '🌊' },
          { label: 'Dolphin', icon: '🐬' },
          { label: 'Wave', icon: '🌊' },
          { label: 'Dolphin', icon: '🐬' },
        ],
        correct_answer: { label: 'Wave', icon: '🌊' },
        distractors: [
          { label: 'Dolphin', icon: '🐬' },
          { label: 'Boat', icon: '⛵' },
        ],
      },
    ],
  },
  {
    theme: 'Colors and Shapes',
    puzzles: [
      {
        type: 'identify_object',
        voice_prompt: 'Which one of these is red?',
        correct_answer: { label: 'Red circle', icon: '🔴' },
        distractors: [
          { label: 'Blue circle', icon: '🔵' },
          { label: 'Green circle', icon: '🟢' },
        ],
      },
      {
        type: 'sequence_logic',
        voice_prompt: 'Look at the pattern. What comes next?',
        sequence: [
          { label: 'Red circle', icon: '🔴' },
          { label: 'Blue circle', icon: '🔵' },
          { label: 'Red circle', icon: '🔴' },
        ],
        correct_answer: { label: 'Blue circle', icon: '🔵' },
        distractors: [
          { label: 'Yellow circle', icon: '🟡' },
          { label: 'Green circle', icon: '🟢' },
        ],
      },
      {
        type: 'identify_object',
        voice_prompt: 'Which one of these is a square?',
        correct_answer: { label: 'Square', icon: '🟦' },
        distractors: [
          { label: 'Circle', icon: '🔵' },
          { label: 'Triangle', icon: '🔺' },
        ],
      },
      {
        type: 'identify_object',
        voice_prompt: 'Which one shows two hearts?',
        correct_answer: { label: 'Two hearts', icon: '❤️❤️' },
        distractors: [
          { label: 'One heart', icon: '❤️' },
          { label: 'Three hearts', icon: '❤️❤️❤️' },
        ],
      },
      {
        type: 'identify_object',
        voice_prompt: 'Which one of these is yellow?',
        correct_answer: { label: 'Yellow circle', icon: '🟡' },
        distractors: [
          { label: 'Purple circle', icon: '🟣' },
          { label: 'Orange circle', icon: '🟠' },
        ],
      },
      {
        type: 'sequence_logic',
        voice_prompt: 'Look at the pattern. What comes next?',
        sequence: [
          { label: 'Triangle', icon: '🔺' },
          { label: 'Square', icon: '🟦' },
          { label: 'Triangle', icon: '🔺' },
          { label: 'Square', icon: '🟦' },
        ],
        correct_answer: { label: 'Triangle', icon: '🔺' },
        distractors: [
          { label: 'Square', icon: '🟦' },
          { label: 'Circle', icon: '🔵' },
        ],
      },
    ],
  },
  {
    theme: 'In the Jungle',
    puzzles: [
      {
        type: 'identify_object',
        voice_prompt: 'Which one of these is a big cat?',
        correct_answer: { label: 'Tiger', icon: '🐯' },
        distractors: [
          { label: 'Frog', icon: '🐸' },
          { label: 'Butterfly', icon: '🦋' },
        ],
      },
      {
        type: 'sequence_logic',
        voice_prompt: 'Look at the pattern. What comes next?',
        sequence: [
          { label: 'Monkey', icon: '🐒' },
          { label: 'Banana', icon: '🍌' },
          { label: 'Monkey', icon: '🐒' },
        ],
        correct_answer: { label: 'Banana', icon: '🍌' },
        distractors: [
          { label: 'Palm tree', icon: '🌴' },
          { label: 'Snake', icon: '🐍' },
        ],
      },
      {
        type: 'identify_object',
        voice_prompt: 'Which one of these is an insect?',
        correct_answer: { label: 'Butterfly', icon: '🦋' },
        distractors: [
          { label: 'Car', icon: '🚗' },
          { label: 'Tree', icon: '🌳' },
        ],
      },
      {
        type: 'identify_object',
        voice_prompt: 'Which one shows three bananas?',
        correct_answer: { label: 'Three bananas', icon: '🍌🍌🍌' },
        distractors: [
          { label: 'One banana', icon: '🍌' },
          { label: 'Two bananas', icon: '🍌🍌' },
        ],
      },
      {
        type: 'identify_object',
        voice_prompt: 'Which one of these is a bird?',
        correct_answer: { label: 'Parrot', icon: '🦜' },
        distractors: [
          { label: 'Snake', icon: '🐍' },
          { label: 'Mushroom', icon: '🍄' },
        ],
      },
      {
        type: 'sequence_logic',
        voice_prompt: 'Look at the pattern. What comes next?',
        sequence: [
          { label: 'Palm tree', icon: '🌴' },
          { label: 'Elephant', icon: '🐘' },
          { label: 'Palm tree', icon: '🌴' },
          { label: 'Elephant', icon: '🐘' },
        ],
        correct_answer: { label: 'Palm tree', icon: '🌴' },
        distractors: [
          { label: 'Elephant', icon: '🐘' },
          { label: 'Parrot', icon: '🦜' },
        ],
      },
    ],
  },
  {
    theme: 'Weather and Sky',
    puzzles: [
      {
        type: 'identify_object',
        voice_prompt: 'Which one of these falls from the sky when it rains?',
        correct_answer: { label: 'Raindrop', icon: '💧' },
        distractors: [
          { label: 'Sock', icon: '🧦' },
          { label: 'Chair', icon: '🪑' },
        ],
      },
      {
        type: 'sequence_logic',
        voice_prompt: 'Look at the pattern. What comes next?',
        sequence: [
          { label: 'Cloud', icon: '☁️' },
          { label: 'Rainbow', icon: '🌈' },
          { label: 'Cloud', icon: '☁️' },
        ],
        correct_answer: { label: 'Rainbow', icon: '🌈' },
        distractors: [
          { label: 'Sun', icon: '☀️' },
          { label: 'Snowflake', icon: '❄️' },
        ],
      },
      {
        type: 'identify_object',
        voice_prompt: 'Which one of these keeps you dry in the rain?',
        correct_answer: { label: 'Umbrella', icon: '☂️' },
        distractors: [
          { label: 'Balloon', icon: '🎈' },
          { label: 'Spoon', icon: '🥄' },
        ],
      },
      {
        type: 'identify_object',
        voice_prompt: 'Which one shows two clouds?',
        correct_answer: { label: 'Two clouds', icon: '☁️☁️' },
        distractors: [
          { label: 'One cloud', icon: '☁️' },
          { label: 'Three clouds', icon: '☁️☁️☁️' },
        ],
      },
      {
        type: 'identify_object',
        voice_prompt: 'Which one of these is cold?',
        correct_answer: { label: 'Snowman', icon: '⛄' },
        distractors: [
          { label: 'Fire', icon: '🔥' },
          { label: 'Sun', icon: '☀️' },
        ],
      },
      {
        type: 'sequence_logic',
        voice_prompt: 'Look at the pattern. What comes next?',
        sequence: [
          { label: 'Sun', icon: '☀️' },
          { label: 'Sun', icon: '☀️' },
          { label: 'Rain cloud', icon: '🌧️' },
          { label: 'Sun', icon: '☀️' },
          { label: 'Sun', icon: '☀️' },
        ],
        correct_answer: { label: 'Rain cloud', icon: '🌧️' },
        distractors: [
          { label: 'Sun', icon: '☀️' },
          { label: 'Rainbow', icon: '🌈' },
        ],
      },
    ],
  },
];
