import { Component, type ReactNode } from "react";

/** Something drawn from an answer that fails shows its source, and leaves the rest of the page alone. */
export class Guard extends Component<
  { source: string; fallback: ReactNode; children: ReactNode },
  { failedOn: string | null }
> {
  state: { failedOn: string | null } = { failedOn: null };
  static getDerivedStateFromError() {
    return { failedOn: "" };
  }
  componentDidCatch() {
    this.setState({ failedOn: this.props.source });
  }
  componentDidUpdate() {
    // More of the answer has arrived: try again.
    const { failedOn } = this.state;
    if (failedOn && failedOn !== this.props.source) this.setState({ failedOn: null });
  }
  render() {
    return this.state.failedOn === null ? this.props.children : this.props.fallback;
  }
}
