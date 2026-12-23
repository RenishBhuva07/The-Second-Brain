export type NeuralPursuitCategory =
  | 'ambition'
  | 'discipline'
  | 'curiosity'
  | 'mastery'
  | 'consistency'
  | 'execution';

export interface NeuralPursuitQuote {
  readonly id: string;
  readonly text: string;
  readonly category: NeuralPursuitCategory;
}

const AMBITION_QUOTES: readonly NeuralPursuitQuote[] = [
  {
    id: 'ambition-01',
    text: 'Learn relentlessly. Build silently. Become undeniable.',
    category: 'ambition',
  },
  {
    id: 'ambition-02',
    text: 'Build the knowledge your future ambitions will demand.',
    category: 'ambition',
  },
  {
    id: 'ambition-03',
    text: 'Your goals deserve more than your intentions.',
    category: 'ambition',
  },
  {
    id: 'ambition-04',
    text: 'Think in decades. Study with urgency. Create with conviction.',
    category: 'ambition',
  },
  {
    id: 'ambition-05',
    text: 'Outgrow the version of yourself that settled for enough.',
    category: 'ambition',
  },
  {
    id: 'ambition-06',
    text: 'Raise your standards until excellence becomes your baseline.',
    category: 'ambition',
  },
  {
    id: 'ambition-07',
    text: 'Aim for work that makes your earlier doubts irrelevant.',
    category: 'ambition',
  },
  {
    id: 'ambition-08',
    text: 'Do not shrink your vision to match your current skill.',
    category: 'ambition',
  },
  {
    id: 'ambition-09',
    text: 'Ambition without depth fades; ambition backed by craft endures.',
    category: 'ambition',
  },
  {
    id: 'ambition-10',
    text: 'Hunt the hard problems that sharpen who you become.',
    category: 'ambition',
  },
];

const DISCIPLINE_QUOTES: readonly NeuralPursuitQuote[] = [
  {
    id: 'discipline-01',
    text: 'Let your curiosity lead and your discipline sustain you.',
    category: 'discipline',
  },
  {
    id: 'discipline-02',
    text: 'Do not chase the appearance of progress. Chase understanding.',
    category: 'discipline',
  },
  {
    id: 'discipline-03',
    text: 'Quiet focus today builds the leverage you will rely on tomorrow.',
    category: 'discipline',
  },
  {
    id: 'discipline-04',
    text: 'Protect your attention as fiercely as you protect your time.',
    category: 'discipline',
  },
  {
    id: 'discipline-05',
    text: 'Discipline is keeping the promise you made to your clearest self.',
    category: 'discipline',
  },
  {
    id: 'discipline-06',
    text: 'Choose deliberate study over comfortable distraction.',
    category: 'discipline',
  },
  {
    id: 'discipline-07',
    text: 'Structure turns fleeting inspiration into lasting capability.',
    category: 'discipline',
  },
  {
    id: 'discipline-08',
    text: 'When motivation is absent, let your systems carry the standard.',
    category: 'discipline',
  },
  {
    id: 'discipline-09',
    text: 'True freedom is earned through self-command.',
    category: 'discipline',
  },
  {
    id: 'discipline-10',
    text: 'Stay faithful to the craft long after the novelty has worn off.',
    category: 'discipline',
  },
];

const CURIOSITY_QUOTES: readonly NeuralPursuitQuote[] = [
  {
    id: 'curiosity-01',
    text: 'The pursuit of knowledge is the pursuit of possibility.',
    category: 'curiosity',
  },
  {
    id: 'curiosity-02',
    text: 'Your next level begins with what you choose to understand today.',
    category: 'curiosity',
  },
  {
    id: 'curiosity-03',
    text: 'Ask sharper questions and better answers will follow.',
    category: 'curiosity',
  },
  {
    id: 'curiosity-04',
    text: 'Connect one idea deeply and a dozen others illuminate.',
    category: 'curiosity',
  },
  {
    id: 'curiosity-05',
    text: 'Confusion is not a wall; it is the threshold of insight.',
    category: 'curiosity',
  },
  {
    id: 'curiosity-06',
    text: 'Read to think, write to clarify, build to truly know.',
    category: 'curiosity',
  },
  {
    id: 'curiosity-07',
    text: 'Every note you refine sharpens the lens through which you think.',
    category: 'curiosity',
  },
  {
    id: 'curiosity-08',
    text: 'Stay humble enough to question what you already know.',
    category: 'curiosity',
  },
  {
    id: 'curiosity-09',
    text: 'Deep curiosity turns ordinary days into breakthroughs.',
    category: 'curiosity',
  },
  {
    id: 'curiosity-10',
    text: 'Collect ideas with care; synthesize them with courage.',
    category: 'curiosity',
  },
];

const MASTERY_QUOTES: readonly NeuralPursuitQuote[] = [
  {
    id: 'mastery-01',
    text: 'Master the fundamentals. The extraordinary follows.',
    category: 'mastery',
  },
  {
    id: 'mastery-02',
    text: 'Every concept you master expands the boundaries of what you can build.',
    category: 'mastery',
  },
  {
    id: 'mastery-03',
    text: 'The quiet pursuit of mastery creates remarkable results.',
    category: 'mastery',
  },
  {
    id: 'mastery-04',
    text: 'Depth is the rarest advantage in a distracted world.',
    category: 'mastery',
  },
  {
    id: 'mastery-05',
    text: 'Precision is born from revisiting what others rush past.',
    category: 'mastery',
  },
  {
    id: 'mastery-06',
    text: 'True skill looks effortless only to those who missed the practice.',
    category: 'mastery',
  },
  {
    id: 'mastery-07',
    text: 'Turn complexity into clarity until the system feels second nature.',
    category: 'mastery',
  },
  {
    id: 'mastery-08',
    text: 'Refine the details nobody sees; they define everything people trust.',
    category: 'mastery',
  },
  {
    id: 'mastery-09',
    text: 'Mastery is never finished; it is a standard you renew daily.',
    category: 'mastery',
  },
  {
    id: 'mastery-10',
    text: 'Understand the principle, and you command a thousand variations.',
    category: 'mastery',
  },
];

const CONSISTENCY_QUOTES: readonly NeuralPursuitQuote[] = [
  {
    id: 'consistency-01',
    text: 'Make progress a practice, not an occasional event.',
    category: 'consistency',
  },
  {
    id: 'consistency-02',
    text: 'Small, honest efforts compound into quiet authority.',
    category: 'consistency',
  },
  {
    id: 'consistency-03',
    text: 'Patience is confidence in the pace of real growth.',
    category: 'consistency',
  },
  {
    id: 'consistency-04',
    text: 'Return to the page daily; brilliance is built in layers.',
    category: 'consistency',
  },
  {
    id: 'consistency-05',
    text: 'What you revisit consistently becomes part of how you think.',
    category: 'consistency',
  },
  {
    id: 'consistency-06',
    text: 'Steady momentum outlasts every burst of intensity.',
    category: 'consistency',
  },
  {
    id: 'consistency-07',
    text: 'Give your craft another quiet hour and watch the distance widen.',
    category: 'consistency',
  },
  {
    id: 'consistency-08',
    text: 'Long-term thinking makes short-term noise easy to ignore.',
    category: 'consistency',
  },
  {
    id: 'consistency-09',
    text: 'Trust the slow architecture of habits that outlive mood.',
    category: 'consistency',
  },
  {
    id: 'consistency-10',
    text: 'Every return to the work strengthens the neural path forward.',
    category: 'consistency',
  },
];

const EXECUTION_QUOTES: readonly NeuralPursuitQuote[] = [
  {
    id: 'execution-01',
    text: 'Dream boldly. Study deeply. Execute relentlessly.',
    category: 'execution',
  },
  {
    id: 'execution-02',
    text: 'Learn with purpose. Execute with precision.',
    category: 'execution',
  },
  {
    id: 'execution-03',
    text: 'Become more capable than you were yesterday.',
    category: 'execution',
  },
  {
    id: 'execution-04',
    text: 'Your greatest project is the person you are becoming.',
    category: 'execution',
  },
  {
    id: 'execution-05',
    text: 'Ideas gain weight only when you test them against reality.',
    category: 'execution',
  },
  {
    id: 'execution-06',
    text: 'Translate insight into action before the spark cools.',
    category: 'execution',
  },
  {
    id: 'execution-07',
    text: 'Ship the work, study the outcome, and sharpen the next attempt.',
    category: 'execution',
  },
  {
    id: 'execution-08',
    text: 'Clarity of thought shows up as decisiveness in execution.',
    category: 'execution',
  },
  {
    id: 'execution-09',
    text: 'Knowledge becomes power only when you put it to work.',
    category: 'execution',
  },
  {
    id: 'execution-10',
    text: 'Build things that prove you understood what you studied.',
    category: 'execution',
  },
];

const CATEGORY_GROUPS: readonly (readonly NeuralPursuitQuote[])[] = [
  AMBITION_QUOTES,
  DISCIPLINE_QUOTES,
  CURIOSITY_QUOTES,
  MASTERY_QUOTES,
  CONSISTENCY_QUOTES,
  EXECUTION_QUOTES,
];

function interleaveQuoteGroups(
  groups: readonly (readonly NeuralPursuitQuote[])[]
): readonly NeuralPursuitQuote[] {
  const maxLength = Math.max(...groups.map((group) => group.length), 0);
  const interleaved: NeuralPursuitQuote[] = [];

  for (let index = 0; index < maxLength; index += 1) {
    for (const group of groups) {
      const quote = group[index];
      if (quote) {
        interleaved.push(Object.freeze({ ...quote }));
      }
    }
  }

  return Object.freeze(interleaved);
}

/**
 * Immutable local collection of 60 original motivational quotes across six
 * interleaved themes for The Second Brain dashboard footer.
 */
export const NEURAL_PURSUIT_QUOTES: readonly NeuralPursuitQuote[] =
  interleaveQuoteGroups(CATEGORY_GROUPS);
