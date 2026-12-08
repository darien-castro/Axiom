'use client';
import { cn } from "@/lib/utils";
import { useRef, useEffect } from "react";
import { Engine, physNode } from "./engine";

export interface PhysicsAssignment {
  name: string;
  weight: number;
}

export interface PhysicsCourse {
  name: string;
  credits: number;
  gradeLow: boolean;
  assignments: PhysicsAssignment[];
}

function getMouseInput(canvas: HTMLCanvasElement, evt: MouseEvent) {
  const rect = canvas.getBoundingClientRect();
  const x = evt.clientX - rect.left;
  const y = evt.clientY - rect.top;
  return { x, y };
}

const DEFAULT_COURSES: PhysicsCourse[] = [
  { name: "MATH 2164", credits: 3, gradeLow: false, assignments: [] },
  { name: "ITSC 2181", credits: 4, gradeLow: true, assignments: [] },
  { name: "ITCS 3160", credits: 3, gradeLow: false, assignments: [] },
  { name: "PHYS 2101", credits: 3, gradeLow: true, assignments: [] },
  { name: "PHYS 2101L", credits: 1, gradeLow: false, assignments: [] },
];

interface PhysicsViewProps {
  className?: string;
  courses?: PhysicsCourse[];
}

export default function PhysicsView({ className, courses }: PhysicsViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeCourses = courses && courses.length > 0 ? courses : DEFAULT_COURSES;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const width = canvas.offsetWidth || 600;
    const height = canvas.offsetHeight || 360;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const engine = new Engine(0.005, { width, height }, ctx);

    for (const course of activeCourses) {
      engine.addNode(new physNode(course));
    }

    engine.start();

    const handleMouseMove = (evt: MouseEvent) => {
      const mousePos = getMouseInput(canvas, evt);
      if (engine.setMousePos) {
        engine.setMousePos({
          ...mousePos,
          clicked: evt.buttons === 1,
        });
      }
    };

    const handleMouseLeave = () => {
      engine.setMousePos(null);
    };

    canvas.addEventListener("mousemove", handleMouseMove);
    canvas.addEventListener("mouseleave", handleMouseLeave);

    return () => {
      canvas.removeEventListener("mousemove", handleMouseMove);
      canvas.removeEventListener("mouseleave", handleMouseLeave);
      engine.stop();
    };
  }, [activeCourses]);

  return (
    <canvas
      ref={canvasRef}
      className={cn(className, "w-full h-full bg-[#32364A] cursor-grab active:cursor-grabbing")}
    />
  );
}
