"use client";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export const PrintButton = ({ label = "Print" }: { label?: string }) => (
  <Button variant="secondary" onClick={() => window.print()}><Printer /> {label}</Button>
);
