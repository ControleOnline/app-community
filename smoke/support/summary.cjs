// Merges the per-screen JSON reports into smoke-results/summary.md (pt-BR, ready for the issue).
const fs = require('fs');
const path = require('path');
const {resultsDir} = require('./env.cjs');

const KIND_LABEL = {
  'raw-key': 'chave crua',
  english: 'inglês',
  unaccented: 'sem acento',
};

function writeSummary(baseUrl) {
  const capturesDir = path.join(resultsDir, 'screens');
  if (!fs.existsSync(capturesDir)) return null;
  const reports = fs
    .readdirSync(capturesDir)
    .filter(file => file.endsWith('.json'))
    .sort()
    .map(file => JSON.parse(fs.readFileSync(path.join(capturesDir, file), 'utf8')));
  if (reports.length === 0) return null;

  const lines = [`# Smoke de tela — ${baseUrl}`, '', `Gerado em ${new Date().toISOString()}.`, ''];
  for (const report of reports) {
    lines.push(`## ${report.title} (${report.project})`, '');
    lines.push(`- Rota aberta: \`${report.url.replace(baseUrl, '') || '/'}\``);
    lines.push(`- Captura: \`smoke-results/${report.capture}\``);
    lines.push(`- Textos suspeitos: ${report.textIssues.length}`);
    for (const issue of report.textIssues.slice(0, 30)) {
      lines.push(`  - ${KIND_LABEL[issue.kind] || issue.kind}: "${issue.term}" em "${issue.line}"`);
    }
    lines.push(`- Erros de execução na página: ${report.pageErrors.length}`);
    for (const error of report.pageErrors.slice(0, 10)) lines.push(`  - ${error}`);
    lines.push(`- Erros no console: ${report.consoleErrors.length}`);
    for (const error of report.consoleErrors.slice(0, 10)) lines.push(`  - ${error.slice(0, 200)}`);
    lines.push(`- Chamadas à API com erro: ${report.failedRequests.length}`);
    for (const request of report.failedRequests.slice(0, 10)) lines.push(`  - ${request}`);
    for (const step of report.skippedSteps || []) lines.push(`- Etapa não exibida neste ambiente: ${step}`);
    lines.push('');
  }
  const file = path.join(resultsDir, 'summary.md');
  fs.writeFileSync(file, lines.join('\n'));
  return file;
}

module.exports = {writeSummary};
