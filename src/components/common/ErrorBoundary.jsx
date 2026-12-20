import { Component } from 'react';
import { attemptChunkReload, isChunkLoadError } from '../../utils/lazyWithRetry';
import './ErrorBoundary.css';

export default class ErrorBoundary extends Component {
  state = { hasError: false, isStaleChunk: false };

  static getDerivedStateFromError(error) {
    return { hasError: true, isStaleChunk: isChunkLoadError(error) };
  }

  componentDidCatch(error, info) {
    // Hook for a real error-reporting service (Sentry, etc.) later.
    if (isChunkLoadError(error) && attemptChunkReload()) {
      return;
    }
    console.error('TravelSphere UI error:', error, info?.componentStack);
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, isStaleChunk: false });
    }
  }

  componentDidMount() {
    window.addEventListener('hashchange', this.handleReset);
    window.addEventListener('popstate', this.handleReset);
  }

  componentWillUnmount() {
    window.removeEventListener('hashchange', this.handleReset);
    window.removeEventListener('popstate', this.handleReset);
  }

  handleReset = () => {
    if (this.state.hasError) {
      this.setState({ hasError: false, isStaleChunk: false });
    }
  };

  handleRetry = () => {
    if (this.state.isStaleChunk) {
      window.location.reload();
      return;
    }
    this.setState({ hasError: false, isStaleChunk: false });
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <main className="error-boundary" role="alert">
        <div className="error-boundary-inner">
          <span className="error-boundary-eyebrow">Something went wrong</span>
          <h1>A small detour on <em>an otherwise good trip.</em></h1>
          <p>This page hit an unexpected problem. Your data is safe. Try again, or head back home.</p>
          <div className="error-boundary-actions">
            <button type="button" onClick={this.handleRetry}>Try again</button>
            <a href="#/" onClick={this.handleRetry}>Back to home</a>
          </div>
        </div>
      </main>
    );
  }
}
