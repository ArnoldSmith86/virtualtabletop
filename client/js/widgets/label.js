import { Widget } from './widget.js';

export class Label extends Widget {
  constructor(id) {
    super(id);
    this.input = document.createElement('textarea');

    this.addDefaults({
      height: 20,
      movable: false,
      layer: -2,
      typeClasses: 'widget label',
      clickable: false,
      spellCheck: false,
      tabIndex: null,
      placeholderText: '',

      text: '',
      editable: false,
      twoRowBottomAlign: false
    });

    this.domElement.appendChild(this.input);
    this.input.addEventListener('keyup', e=>{
      if(this.get('editable') && e.target.value !== this.get('text'))
        this.setText(e.target.value)
    });
  }

  applyDeltaToDOM(delta) {
    super.applyDeltaToDOM(delta);
    if(this.input && (delta.text !== undefined || delta.twoRowBottomAlign !== undefined || delta.height !== undefined || delta.width !== undefined || delta.css !== undefined)) {
      const css = JSON.stringify(this.get('css'));
      const fontSizeMatch = css.match(/font-size"?:"? *([0-9]+) *px/);
      const fontSize = fontSizeMatch ? +fontSizeMatch[1] : 16;
      if(css.match(/line-height/))
        this.input.style.removeProperty('line-height');
      else
        this.input.style.lineHeight = `${Math.round(fontSize*1.2)}px`;

      const height = this.get('height');
      this.input.value = this.get('text');
      if(this.get('twoRowBottomAlign')) {
        this.input.style.height = '5px';
        this.input.style.paddingTop = '0';
        const contentHeight = this.input.scrollHeight;
        const offset = contentHeight < height ? height - contentHeight : 0;
        this.input.style.height = (height - offset) + 'px';
        this.input.style.paddingTop = `${offset}px`;
        this.input.style.overflowY = contentHeight - height < 5 ? 'hidden' : 'scroll';
      } else {
        this.input.style.height = height + 'px';
        this.input.style.paddingTop = '0';
        this.input.style.overflowY = this.input.scrollHeight - height < 5 ? 'hidden' : 'scroll';
      }
    }

    if(delta.placeholderText !== undefined)
      this.input.setAttribute('placeholder', this.get('placeholderText'));

    if(delta.editable !== undefined || delta.tabIndex !== undefined) {
      if(this.get('editable')) {
        this.input.removeAttribute('readonly');
        if(this.get('tabIndex') !== null)
          this.input.setAttribute('tabindex', this.get('tabIndex'));
        else
          this.input.removeAttribute('tabindex');
      } else {
        this.input.setAttribute('readonly', true);
        this.input.setAttribute('tabindex', -1);
      }
    }

    if(delta.spellCheck !== undefined)
      this.input.setAttribute('spellcheck', this.get('spellCheck') === true);

  }
}
