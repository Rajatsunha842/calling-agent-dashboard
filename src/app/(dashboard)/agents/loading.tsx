import { CardSkeleton, Line, Loading } from "@/components/data/skeletons";

export default function AgentsLoading() {
  return (
    <Loading label="Loading agents">
      <Line w={50} />
      <CardSkeleton lines={3} />
      <CardSkeleton lines={3} />
    </Loading>
  );
}
