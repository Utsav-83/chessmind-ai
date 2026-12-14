"use client";
import {ChessLoader} from "../../components/ChessLoader";
import {Suspense} from "react";
import {useSearchParams} from "next/navigation";
import {PuzzlesPage} from "../../components/puzzles/PuzzlePlay";
import {PersonalPage} from "../insights/PersonalPage";

function PuzzleMode() {
  const params=useSearchParams();
  return params.get("personal")==="1"?<PersonalPage/>:<PuzzlesPage/>;
}

export default function Page(){
  return <Suspense fallback={<ChessLoader label="Loading puzzles…"/>}><PuzzleMode/></Suspense>;
}
