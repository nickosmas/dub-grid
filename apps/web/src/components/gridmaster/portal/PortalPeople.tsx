"use client";

import { useState } from "react";
import { PortalHeading } from "./PortalCard";
import { FindBox, PeopleResults } from "./PortalFind";

export default function PortalPeople() {
  const [term, setTerm] = useState("");
  return (
    <div className="flex flex-col gap-[18px]">
      <PortalHeading title="People" subtitle="All people, with or without an account." />
      <FindBox value={term} onChange={setTerm} label="Name or email" />
      <PeopleResults term={term} />
    </div>
  );
}
