export function R2UsageBanner({ notices }: { notices: string[] }) {
  if (notices.length === 0) return null;
  return (
    <div className="usage-banner" role="status">
      {notices.map((notice) => (
        <p key={notice}>{notice}</p>
      ))}
    </div>
  );
}
