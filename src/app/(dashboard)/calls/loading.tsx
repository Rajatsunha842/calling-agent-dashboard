import { FilterBarSkeleton, Loading, TableSkeleton } from "@/components/data/skeletons";

export default function CallsLoading() {
  return (
    <Loading label="Loading calls">
      <FilterBarSkeleton fields={7} />
      <TableSkeleton columns={6} />
    </Loading>
  );
}
