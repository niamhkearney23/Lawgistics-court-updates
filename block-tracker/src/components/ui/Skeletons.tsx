const Bar = ({ w, h = 16 }: { w: string | number; h?: number }) => <div className="skeleton" style={{ width: w, height: h }} />;

function Heading() {
  return (
    <div className="heading">
      <div className="heading__text">
        <Bar w={160} h={14} />
        <Bar w={320} h={40} />
      </div>
    </div>
  );
}

export function LawyerDashboardSkeleton() {
  return (
    <main className="page" aria-busy="true" aria-label="Loading">
      <Heading />
      <div className="dash">
        <div className="dash__col">
          <div className="section section--ink dash__finance">
            <Bar w="100%" h={120} />
          </div>
          <div className="section dash__blocks">
            <Bar w="100%" h={260} />
          </div>
        </div>
        <div className="dash__col dash__col--side">
          <div className="dash__lead">
            <div className="skeleton" style={{ height: 176 }} />
          </div>
        </div>
      </div>
    </main>
  );
}

export function AdminOverviewSkeleton() {
  return (
    <main className="page" aria-busy="true" aria-label="Loading">
      <Heading />
      <div className="section section--ink">
        <Bar w="100%" h={180} />
      </div>
      <div className="section">
        <Bar w="100%" h={280} />
      </div>
    </main>
  );
}

export function PageSkeleton() {
  return (
    <main className="page page--medium" aria-busy="true" aria-label="Loading">
      <Heading />
      <div className="section section--ink">
        <Bar w="100%" h={320} />
      </div>
    </main>
  );
}
