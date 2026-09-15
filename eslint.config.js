const js  = require('@eslint/js');
const gas = require('eslint-plugin-googleappsscript');

// Funções globais partilhadas entre ficheiros .gs (GAS partilha o mesmo scope)
const gasSharedGlobals = {
  getSpreadsheet:     'readonly',
  initLancamentos:    'readonly',
  safe_:              'readonly',
  toIso_:             'readonly',
  SHEET:              'readonly',
  MONTH_NAMES:        'readonly',
  MONTH_SHORT:        'readonly',
  requireAuthorized_: 'readonly',
};

module.exports = [
  js.configs.recommended,
  {
    files: ['*.gs'],
    plugins: { googleappsscript: gas },
    languageOptions: {
      ecmaVersion: 2020,
      globals: {
        ...gas.environments.googleappsscript.globals,
        ...gasSharedGlobals,
      },
    },
    rules: {
      // Endpoints GAS são chamados por google.script.run — ESLint não vê o HTML
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^(doGet|include|setup|init|send|get|save|edit|delete|update|backup|lancam|marcar|calcul|set|fs|lancar|salvar|add|remove|confirm|open|close|render|load|toggle)' }],
      'no-console': 'off',
      'eqeqeq':     ['error', 'always'],
      'no-var':     'error',
    },
  },
];
