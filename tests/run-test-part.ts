/**
 * Runs named module suites on their own, so the full set can be split across
 * processes: `run-tests.ts --core` plus `run-test-part.ts <name> <name> ...`.
 */
import { SUITES } from './test-suites.ts';

const names = process.argv.slice(2);
const unknown = names.filter((name) => !SUITES.some((suite) => suite.name === name));
if (!names.length || unknown.length) {
  console.error(`Unknown suite: ${unknown.join(', ') || '(none given)'}. Known: ${SUITES.map((s) => s.name).join(', ')}`);
  process.exit(2);
}
let failures = 0, checks = 0;
for (const suite of SUITES.filter((s) => names.includes(s.name))) {
  const started = performance.now();
  await suite.run((name, condition, detail = '') => {
    checks++;
    if (!condition) failures++;
    console.log(condition ? `  ok   ${name}` : `  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  });
  console.log(`       ${suite.name}: ${((performance.now() - started) / 1000).toFixed(1)} s`);
}
console.log(`\n${failures === 0 ? 'PASS' : 'FAIL'} — ${checks - failures}/${checks} checks\n`);
process.exit(failures === 0 ? 0 : 1);
