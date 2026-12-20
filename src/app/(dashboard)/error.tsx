"use client";

import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function PageError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <Card className="mx-auto mt-10 max-w-md text-center">
      <CardHeader className="items-center">
        <AlertTriangle className="size-8 text-destructive" />
        <CardTitle>This page could not be shown</CardTitle>
        <CardDescription>
          Something went wrong while loading it. Your data is safe. Try again, and if it keeps happening, restart the
          dashboard.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button onClick={() => retry()}>Try again</Button>
      </CardContent>
    </Card>
  );
}
