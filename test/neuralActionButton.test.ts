import { test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  BookmarkActionButton,
  FavoriteActionButton,
  NeuralActionButton,
} from '../src/components/ui/NeuralActionButton.tsx';

test('NeuralActionButton renders full presentation with universal 36px dimensions', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      NeuralActionButton,
      { variant: 'learn', presentation: 'full' },
      'Mark as Learned'
    )
  );

  assert.match(html, /^<button /);
  assert.match(html, /type="button"/);
  assert.match(html, /\bh-9\b/);
  assert.match(html, /rounded-\[10px\]/);
  assert.match(html, /text-\[13px\]/);
  assert.match(html, /font-semibold/);
  assert.match(html, /motion-reduce:transition-none/);
  assert.match(html, /Mark as Learned/);
});

test('NeuralActionButton renders compact presentation with 30px icon-only dimensions', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      NeuralActionButton,
      { variant: 'neutral', presentation: 'compact', 'aria-label': 'More actions' },
      'Hidden Label'
    )
  );

  assert.match(html, /h-\[30px\]/);
  assert.match(html, /w-\[30px\]/);
  assert.match(html, /rounded-\[8px\]/);
  assert.doesNotMatch(html, /Hidden Label/);
});

test('FavoriteActionButton toggles aria-pressed and gold vs neutral surface', () => {
  const unselectedHtml = renderToStaticMarkup(
    React.createElement(FavoriteActionButton, { favorited: false })
  );
  const selectedHtml = renderToStaticMarkup(
    React.createElement(FavoriteActionButton, { favorited: true })
  );

  assert.match(unselectedHtml, /aria-pressed="false"/);
  assert.match(unselectedHtml, /Favorite/);
  assert.match(unselectedHtml, /from-white/);

  assert.match(selectedHtml, /aria-pressed="true"/);
  assert.match(selectedHtml, /Favorited/);
  assert.match(selectedHtml, /#FDE047/);
});

test('BookmarkActionButton toggles aria-pressed and sapphire vs neutral surface', () => {
  const unselectedHtml = renderToStaticMarkup(
    React.createElement(BookmarkActionButton, { bookmarked: false })
  );
  const selectedHtml = renderToStaticMarkup(
    React.createElement(BookmarkActionButton, { bookmarked: true })
  );

  assert.match(unselectedHtml, /aria-pressed="false"/);
  assert.match(unselectedHtml, /Bookmark/);
  assert.match(unselectedHtml, /from-white/);

  assert.match(selectedHtml, /aria-pressed="true"/);
  assert.match(selectedHtml, /Bookmarked/);
  assert.match(selectedHtml, /from-sky-400/);
});

test('NeuralActionButton loading state sets disabled and aria-busy', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      NeuralActionButton,
      { variant: 'revise', loading: true },
      'Mark as Revised'
    )
  );

  assert.match(html, /disabled=""/);
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /animate-spin/);
});
