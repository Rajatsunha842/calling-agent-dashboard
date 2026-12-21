import { CardSkeleton, Line, Loading } from "@/components/data/skeletons";

export default function CallLoading() {
  return (
    <Loading label="Loading this call">
      <Line w={12} />
      <Line w={30} className="h-5" />
      <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
        <div className="flex flex-col gap-4">
          <CardSkeleton lines={2} />
          <CardSkeleton lines={3} />
          <CardSkeleton lines={4} />
        </div>
        <CardSkeleton lines={12} />
      </div>
    </Loading>
  );
}
