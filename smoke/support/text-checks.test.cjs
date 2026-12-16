const test = require('node:test');
const assert = require('node:assert/strict');
const {findTextIssues} = require('./text-checks.cjs');

const terms = text => findTextIssues(text).map(issue => `${issue.kind}:${issue.term}`);

test('flags raw keys, English labels and unaccented pt-BR words', () => {
  assert.deepEqual(terms('queue_product_import\nINTEGRATION\nConnect Mercado Livre\nConfiguracoes'), [
    'raw-key:queue_product_import',
    'english:INTEGRATION',
    'english:Connect',
    'unaccented:Configuracoes',
  ]);
});

test('keeps correct pt-BR texts, domains and ambiguous words quiet', () => {
  assert.deepEqual(
    terms('Você não tem pedidos no período\nwww.controleonline.com • Suporte\nStatus\nWebhook\nEstoque inicial'),
    [],
  );
});
