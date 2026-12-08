/* AgentHQ original cast: 27 invented office characters.
 * Columns: id, name, hairStyle, hairColor, skinColor, outfit, outfit colour,
 *          trim colour, facial hair, eyewear, build */
(function () {
  'use strict';
  const rows = [
    ['aina', 'Aina', 'hijab', '#2f7f7a', '#e8b98c', 'blazer', '#40507a', '#f4efe6', '', '', 1],
    ['bram', 'Bram', 'bald', '#8a5a34', '#f6cdb0', 'hoodie', '#5f7f4a', '#d9e2c8', 'beard', '', 1.14],
    ['chen', 'Chen', 'undercut', '#17171f', '#f3d2a8', 'vest', '#6b4f8f', '#f8fafc', '', 'round', 0.96],
    ['devi', 'Devi', 'braid', '#1c1412', '#a9683f', 'cardigan', '#d9a02b', '#fff4d6', '', '', 1],
    ['emeka', 'Emeka', 'flattop', '#16110f', '#6f4228', 'shirt', '#2f9fbf', '#e0f6fb', 'goatee', '', 1.04],
    ['farid', 'Farid', 'songkok', '#1d1d24', '#d59d6c', 'shirt', '#3f8a5a', '#eaf5ec', 'stubble', '', 1],
    ['greta', 'Greta', 'pixie', '#b9c0cc', '#fbdcc4', 'turtleneck', '#2f3546', '#7c8499', '', 'square', 0.95],
    ['hugo', 'Hugo', 'mohawk', '#2f9e8f', '#e5b083', 'jacket', '#4a4a55', '#e8e8ee', '', '', 1],
    ['imani', 'Imani', 'afro', '#3a2318', '#8a5433', 'dress', '#d2603f', '#ffd9c7', '', '', 1],
    ['jonas', 'Jonas', 'manbun', '#c99a4a', '#f4c9a5', 'flannel', '#a33b3b', '#2d2d38', 'beard', '', 1.06],
    ['kavita', 'Kavita', 'ponytail', '#241a1a', '#c4875a', 'blazer', '#8c2f57', '#fbe3ec', '', 'round', 0.97],
    ['liang', 'Liang', 'side', '#4a4f5c', '#efcb9f', 'cardigan', '#5a6b7d', '#dfe7ef', '', 'square', 1.02],
    ['mira', 'Mira', 'pigtails', '#7b3fa0', '#fadcc8', 'hoodie', '#e58aa8', '#fff0f5', '', '', 0.92],
    ['nadia', 'Nadia', 'hijab', '#a0455c', '#c98f63', 'cardigan', '#e7dccb', '#7a4a52', '', 'round', 1],
    ['otto', 'Otto', 'ring', '#d6d9df', '#f1c3a6', 'vest', '#7a5a38', '#f3ead9', 'moustache', 'round', 1.1],
    ['priya', 'Priya', 'bun', '#2b1b16', '#b8794c', 'turtleneck', '#1f7a6e', '#9ad8cc', '', '', 1],
    ['quinn', 'Quinn', 'shag', '#e06a8c', '#f7d3b8', 'jacket', '#3b4f9c', '#f2f4ff', '', '', 0.95],
    ['rafa', 'Rafa', 'waves', '#5a3620', '#d29a6b', 'flannel', '#2f6f8f', '#14323f', 'stubble', '', 1.03],
    ['sakura', 'Sakura', 'hime', '#1a1c2c', '#f8d9bd', 'dress', '#4d62a8', '#e9edff', '', '', 0.94],
    ['tomas', 'Tomas', 'cornrows', '#14100e', '#7d4b2c', 'blazer', '#2e6b4f', '#f4f1e8', 'goatee', '', 1.08],
    ['uma', 'Uma', 'locs', '#4a2c1a', '#96603c', 'shirt', '#f2b33d', '#5b3b10', '', 'square', 1],
    ['viktor', 'Viktor', 'buzz', '#c4b28a', '#f0c4a2', 'turtleneck', '#7a2e34', '#d9a0a4', 'stubble', '', 1.12],
    ['wei', 'Wei', 'curtains', '#2a2320', '#edc79c', 'hoodie', '#e0752d', '#ffe3c7', '', 'square', 0.98],
    ['ximena', 'Ximena', 'sidebraid', '#6b2d22', '#dba57a', 'jacket', '#27856f', '#e3fbf4', '', '', 1],
    ['yusuf', 'Yusuf', 'turban', '#d9772b', '#b57a4e', 'vest', '#33415c', '#e6ebf5', 'beard', '', 1.05],
    ['zola', 'Zola', 'puffs', '#2a1712', '#704325', 'cardigan', '#8d6cc9', '#f1eaff', '', 'round', 0.96],
    ['arlo', 'Arlo', 'headscarf', '#c23f4b', '#f5cdae', 'flannel', '#4f6b3a', '#26331d', 'moustache', '', 1]
  ];
  const keys = ['id', 'name', 'hairStyle', 'hairColor', 'skinColor', 'outfit', 'primaryColor', 'secondaryColor', 'facial', 'eyewear', 'build'];
  const list = rows.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i]])));
  const byId = new Map(list.map((c) => [c.id, c]));
  window.AHQCast = { list, get: (id) => byId.get(id) || null };
})();
