// Heuristics for texts that must not reach a pt-BR screen. They report, they do not judge:
// QA and Design/UX read the list next to the capture. Keep the lists short and unambiguous.

// Raw translation keys: snake_case tokens or dotted keys (store.type.key).
// Domains (www.controleonline.com) look like dotted keys and are skipped.
const DOMAIN_LIKE = /\.(com|br|net|org|io|app)$/i;
const RAW_KEY = /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b|\b[a-z]+\.[a-z_]+\.[a-z_]+\b/g;

// Common English UI words that have a pt-BR translation in the Manager.
// Ambiguous words used in pt-BR too (Status, Login, E-mail, Dashboard, Webhook, Token) stay out.
const ENGLISH = [
  'Save', 'Cancel', 'Delete', 'Edit', 'Search', 'Settings', 'Products', 'Product', 'Orders', 'Order',
  'Customers', 'Customer', 'Reports', 'Inventory', 'Stock', 'Import', 'Queue', 'Loading', 'Submit',
  'Close', 'Back', 'Next', 'Previous', 'Reconnect', 'Connect', 'Disconnect', 'Connected', 'Add',
  'Remove', 'Update', 'Refresh', 'Filter', 'Filters', 'Home', 'Profile', 'Logout', 'Sign in',
  'Sign out', 'Users', 'Company', 'Companies', 'Price', 'Prices', 'Quantity', 'Description',
  'Name', 'Actions', 'Details', 'Yes', 'No', 'Confirm', 'Success', 'Error', 'Warning',
  'Initial stock', 'No data', 'Not found', 'Select', 'Required', 'Invoice', 'Shipping',
  'Administration', 'Waiting', 'Pending', 'Account', 'Seller', 'Showcase', 'Welcome', 'Help',
  'Integration', 'Integrations', 'Hero', 'Flow',
];

// pt-BR words that are frequently written without accents.
const UNACCENTED = [
  'nao', 'voce', 'historico', 'configuracao', 'configuracoes', 'integracao', 'integracoes',
  'importacao', 'importacoes', 'descricao', 'acao', 'acoes', 'opcao', 'opcoes', 'numero',
  'endereco', 'preco', 'precos', 'usuario', 'usuarios', 'codigo', 'situacao', 'informacao',
  'informacoes', 'relatorio', 'relatorios', 'pagina', 'minimo', 'maximo', 'disponivel',
  'periodo', 'movimentacao', 'transacao', 'sincronizacao', 'conexao', 'automatico', 'inicio',
  'estatisticas', 'financeiro', 'servico', 'servicos', 'atencao', 'invalido', 'obrigatorio',
];

const escape = word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Case-sensitive ("No" is English, "no" is pt-BR); upper-case labels are checked too.
const englishTerms = [...ENGLISH, ...ENGLISH.filter(word => word.length > 3).map(word => word.toUpperCase())];
const englishPattern = new RegExp(`(^|[^\\p{L}])(${englishTerms.map(escape).join('|')})(?=$|[^\\p{L}])`, 'gu');
const unaccentedPattern = new RegExp(`(^|[^\\p{L}])(${UNACCENTED.map(escape).join('|')})(?=$|[^\\p{L}])`, 'giu');

function lineMatches(line, pattern, group = 2) {
  const found = [];
  pattern.lastIndex = 0;
  let match;
  while ((match = pattern.exec(line))) found.push(match[group]);
  return found;
}

function findTextIssues(text) {
  const issues = [];
  const seen = new Set();
  const push = (kind, term, line) => {
    const key = `${kind}:${term.toLowerCase()}:${line}`;
    if (seen.has(key)) return;
    seen.add(key);
    issues.push({kind, term, line: line.slice(0, 160)});
  };
  for (const rawLine of String(text || '').split('\n')) {
    const line = rawLine.trim();
    if (!line || /^https?:\/\//i.test(line) || /@/.test(line)) continue;
    for (const term of line.match(RAW_KEY) || []) {
      if (!DOMAIN_LIKE.test(term)) push('raw-key', term, line);
    }
    for (const term of lineMatches(line, englishPattern)) push('english', term, line);
    for (const term of lineMatches(line, unaccentedPattern)) push('unaccented', term, line);
  }
  return issues;
}

module.exports = {findTextIssues, ENGLISH, UNACCENTED};
