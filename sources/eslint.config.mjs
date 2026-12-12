// Analyse statique des modules (audit A-01) : seulement des règles qui signalent des erreurs probables, pas le style.
// Les comparaisons x !== x (test de NaN), les tableaux à trou [, v] et les constantes à haute précision de 12_models.js sont voulus.
export default [
  { ignores: ["js/01_i18n.js", "node_modules/**", "dist/**", "tests/**", "ocr_medical/**", "serveur/**", "test/**"] },
  { files: ["js/**/*.js"], languageOptions: { ecmaVersion: 2023, sourceType: "script" },
    rules: { "no-dupe-keys": "error", "no-unreachable": "error", "no-self-assign": "error", "no-dupe-else-if": "error", "no-duplicate-case": "error",
      "no-unsafe-negation": "error", "use-isnan": "error", "valid-typeof": "error", "no-compare-neg-zero": "error", "no-unsafe-finally": "error",
      "no-cond-assign": ["error", "except-parens"], "no-constant-binary-expression": "error", "no-dupe-args": "error", "getter-return": "error", "no-setter-return": "error",
      "no-func-assign": "error", "no-import-assign": "error", "no-obj-calls": "error", "no-unexpected-multiline": "error", "no-invalid-regexp": "error" } },
];
