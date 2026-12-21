import { CardSkeleton, Loading } from "@/components/data/skeletons";

export default function SettingsLoading() {
  return (
    <Loading label="Loading settings">
      <CardSkeleton lines={4} />
      <CardSkeleton lines={6} />
      <CardSkeleton lines={3} />
      <CardSkeleton lines={6} />
    </Loading>
  );
}
