import { Button } from '@/components/ui/button';

export default function HelloWorld() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background">
      <div className="text-center space-y-2">
        <h1 className="text-4xl font-bold tracking-tight text-foreground">
          ¡Hola Mundo!
        </h1>
        <p className="text-muted-foreground text-lg">
          Astro + shadcn/ui + Tailwind CSS v4
        </p>
      </div>
      <div className="flex gap-3">
        <Button>Primario</Button>
        <Button variant="outline">Secundario</Button>
        <Button variant="ghost">Ghost</Button>
      </div>
    </div>
  );
}
