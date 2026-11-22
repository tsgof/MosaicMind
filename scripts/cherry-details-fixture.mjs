export const detailFixture = [
  '# Detail fixture', '', '[TOC]', '',
  '+++ **Extra notes**', 'Hidden example needle.', '', '## Detail subheading', '',
  '- Item visible after expanding', '', '+++', '',
  '+++ First entry', 'First body.',
  '++ Second entry', 'Second body.',
  '++- Third entry', 'Third body.', '+++', '',
  '+++- Open by default', 'Open body.', '+++', '',
  'Final visible paragraph.', '',
].join('\n');
