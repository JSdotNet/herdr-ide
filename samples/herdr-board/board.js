const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

const escape = (value) => String(value).replace(/[&<>"']/g, (character) => entities[character]);

/**
 * The cards as HTML list items, every value escaped.
 * See .devbook/domain/herdr-board/context.md#card
 */
export function renderCards(cards) {
  return cards
    .map(({ title, owner, state }) => `<li class="card" data-state="${escape(state)}">
  <h2>${escape(title)}</h2>
  <dl>
    <div><dt>Owner</dt><dd>${escape(owner)}</dd></div>
    <div><dt>State</dt><dd class="state">${escape(state)}</dd></div>
  </dl>
</li>`)
    .join('\n');
}
