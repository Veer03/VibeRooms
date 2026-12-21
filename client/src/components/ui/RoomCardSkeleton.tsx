/** Skeleton that mirrors RoomCard's geometry so real cards hand off cleanly. */
export default function RoomCardSkeleton() {
  return (
    <div className="sleeve-card pointer-events-none" aria-hidden="true">
      <div className="skeleton room-art !mb-3 !rounded-[0.9rem]" />
      <div className="px-1">
        <div className="flex items-start justify-between gap-2">
          <div className="skeleton h-5 w-2/3" />
          <div className="skeleton h-4 w-4 rounded-lg" />
        </div>
        <div className="skeleton mt-2 h-3.5 w-1/2" />
        <div className="skeleton mt-3 h-4 w-11/12" />
        <div className="mt-3 flex items-center justify-between gap-2">
          <div className="skeleton h-5 w-16 rounded-full" />
          <div className="skeleton h-4 w-24" />
        </div>
      </div>
    </div>
  );
}
