import { CardSkeleton, FilterBarSkeleton, Line, Loading } from "@/components/data/skeletons";

export default function VoicesLoading() {
  return (
    <Loading label="Loading voices">
      <Line w={60} />
      <CardSkeleton lines={2} />
      <FilterBarSkeleton fields={3} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => <CardSkeleton key={i} lines={4} />)}
      </div>
    </Loading>
  );
}
