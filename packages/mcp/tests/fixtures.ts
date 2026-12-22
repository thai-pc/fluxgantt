export const PLAN = JSON.stringify({
  tasks: [
    {
      id: 'design',
      name: 'Design',
      start: '2026-01-05T09:00',
      end: '2026-01-06T17:00',
      progress: 0,
      type: 'task',
    },
    {
      id: 'build',
      name: 'Build',
      start: '2026-01-07T09:00',
      end: '2026-01-09T17:00',
      progress: 0,
      type: 'task',
    },
    {
      id: 'docs',
      name: '=HYPERLINK("x")',
      start: '2026-01-07T09:00',
      end: '2026-01-07T17:00',
      progress: 0,
      type: 'task',
    },
  ],
  dependencies: [
    { from: 'design', to: 'build', type: 'FS' },
    { from: 'design', to: 'docs', type: 'FS' },
  ],
});
