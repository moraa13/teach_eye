const fs = require('fs');
const path = require('path');

const tsPath = path.join(__dirname, '..', 'web', 'src', 'data', 'textbookTasks.ts');
const content = fs.readFileSync(tsPath, 'utf-8');

const match = content.match(/export const TEXTBOOK_TOPICS[^=]*=\s*(\[[\s\S]*?\n\]);/);
if (!match) {
  console.error('Could not find TEXTBOOK_TOPICS');
  process.exit(1);
}

const topics = eval(match[1]);

const sections = topics.map((topic, idx) => ({
  number: `p${topic.pages.replace(/[–-]/g, '-').replace(/\s/g, '')}`,
  title: topic.title,
  chunks: topic.blocks.map((block) => {
    const isTheory = ['Теория', 'Текст', 'Схема', 'Алгоритм'].includes(block.taskNumber);

    if (isTheory) {
      return {
        chunk_type: 'text',
        text: block.stem,
      };
    }

    if (block.answerType === 'choice' && block.choices.length > 0) {
      return {
        chunk_type: 'task_ref',
        task: {
          title: `${block.taskNumber} — ${block.subTopic}`,
          stem_html: `<p>${block.stem.replace(/\n/g, '</p><p>')}</p>`,
          answer_type: 'choice',
          answer: block.choices[block.correctChoice] || '',
          difficulty: block.difficulty,
          widget_config: {
            options: block.choices,
            correct_index: block.correctChoice,
          },
        },
      };
    }

    return {
      chunk_type: 'task_ref',
      task: {
        title: `${block.taskNumber} — ${block.subTopic}`,
        stem_html: `<p>${block.stem.replace(/\n/g, '</p><p>')}</p>`,
        answer_type: block.answerType === 'short' ? 'short' : 'long',
        answer: block.answer || '',
        difficulty: block.difficulty,
      },
    };
  }),
}));

const book = {
  title: 'Информатика. 4 класс. Часть 2',
  grade: '4',
  source_info: 'Бененсон, Паутова. 2013. Ч.2. с.30-70',
  sections,
};

const outPath = path.join(__dirname, '..', 'shared', 'data', 'books', 'benenson_4_part2.json');
fs.writeFileSync(outPath, JSON.stringify(book, null, 2), 'utf-8');
console.log(`Wrote ${outPath} (${sections.length} sections, ${sections.reduce((a, s) => a + s.chunks.length, 0)} chunks)`);
