// Features the client uses that are newer than the browsers in the browserslist key of
// package.json, and that are fine to use anyway wherever they appear - because a browser that
// does not have them ignores them and only loses the improvement they make.
//
// This is the wide brush. A feature that is only safe in one particular place, because of
// something written next to it, belongs at that place instead:
//
//   /* compat-fallback css.properties.overflow.clip: the overflow: hidden above covers it */
//
// Every entry has to keep excusing something: once nothing in the client uses the feature
// anymore, the check reports the entry and it goes. Same rule as for the markers - the list
// stays a description of the client rather than a wish list.

export default [
  {
    feature: 'css.properties.cursor',
    reason: 'a cursor keyword only ever changes the shape of a pointer; a browser driven by a finger has none and ignores it'
  },
  {
    feature: 'css.properties.resize',
    reason: 'iOS has no resize handles at all, so nothing there is resizable with or without the declaration'
  },
  {
    feature: 'css.selectors.selection',
    reason: 'the colours of a text selection; without the rule the browser paints its own'
  },
  {
    feature: 'css.properties.scrollbar-width',
    reason: 'thin or hidden scrollbars; without it the scrollbar keeps its normal width, which costs a few pixels and nothing else'
  },
  {
    feature: 'css.properties.scrollbar-color',
    reason: 'the colours of a scrollbar; without it the browser paints its own, which is what every other scrollbar in the client already looks like'
  },
  {
    feature: 'css.properties.overflow-anchor',
    reason: 'turns scroll anchoring off; a browser without scroll anchoring has nothing to turn off'
  },
  {
    feature: 'css.properties.speak',
    reason: 'keeps screen readers from reading out the ligature names of icon glyphs; nothing visual depends on it'
  }
];
