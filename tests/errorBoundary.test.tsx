/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../components/ErrorBoundary';

const Broken = (): React.ReactElement => {
  throw new Error('boom');
};

afterEach(cleanup);

describe('ErrorBoundary', () => {
  it('offers to download the document when a child throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ErrorBoundary><Broken /></ErrorBoundary>);
    expect(screen.getByRole('button', { name: 'Download my document' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reset style settings' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
  });
});
