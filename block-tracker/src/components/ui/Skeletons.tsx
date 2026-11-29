const Bar = ({ w, h = 16 }: { w: string | number; h?: number }) => (
  <div className="skeleton" style={{ width: w, height: h }} />
);

export function LawyerDashboardSkeleton() {
  return (
    <main className="page" aria-busy="true" aria-label="Loading">
      <div className="hero">
        <div className="stack stack--sm">
          <Bar w={140} h={14} />
          <Bar w={220} h={26} />
        </div>
        <div className="skeleton" style={{ width: 56, height: 56, borderRadius: 999 }} />
      </div>
      <div className="dash">
        <div className="dash__main">
          <div className="skeleton" style={{ height: 96, borderRadius: 12 }} />
          <div className="skeleton" style={{ height: 232, borderRadius: 12 }} />
        </div>
        <div className="dash__side">
          <div className="skeleton" style={{ height: 300, borderRadius: 12 }} />
        </div>
      </div>
    </main>
  );
}

export function AdminOverviewSkeleton() {
  return (
    <main className="page page--wide" aria-busy="true" aria-label="Loading">
      <div className="pagehead">
        <div className="stack stack--sm">
          <Bar w={120} h={14} />
          <Bar w={200} h={26} />
        </div>
        <Bar w={220} h={32} />
      </div>
      <div className="kpis">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton" style={{ height: 116, borderRadius: 12 }} />
        ))}
      </div>
      <div className="admingrid">
        <div className="stack">
          <div className="skeleton" style={{ height: 280, borderRadius: 12 }} />
          <div className="skeleton" style={{ height: 320, borderRadius: 12 }} />
        </div>
        <div className="skeleton" style={{ height: 320, borderRadius: 12 }} />
      </div>
    </main>
  );
}

export function PageSkeleton() {
  return (
    <main className="page page--medium" aria-busy="true" aria-label="Loading">
      <div className="stack stack--sm">
        <Bar w={120} h={14} />
        <Bar w={240} h={26} />
      </div>
      <div className="skeleton" style={{ height: 360, borderRadius: 12 }} />
    </main>
  );
}
