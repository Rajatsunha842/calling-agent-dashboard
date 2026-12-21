import { CardSkeleton, Line, Loading } from "@/components/data/skeletons";

export default function AgentLoading() {
  return (
    <Loading label="Loading this agent">
      <Line w={12} />
      <Line w={30} className="h-5" />
      <CardSkeleton lines={2} />
      <CardSkeleton lines={9} />
      <CardSkeleton lines={3} />
    </Loading>
  );
}
