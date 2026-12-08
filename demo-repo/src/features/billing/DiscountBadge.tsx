import React from 'react';

type Props = { percent: number };

export class DiscountBadge extends React.Component<Props> {
  render() {
    return (
      <span className="discount-badge">
        -{this.props.percent}%
      </span>
    );
  }
}

