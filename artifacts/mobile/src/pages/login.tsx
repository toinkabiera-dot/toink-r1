import { useState } from 'react';
import { useLocation } from 'wouter';
import { useStationLogin } from '@workspace/api-client-react';
import { setStationSession } from '@/lib/session';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Loader2 } from 'lucide-react';

export default function Login() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const loginMutation = useStationLogin();
  
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username || !password) {
      toast({ title: "Error", description: "Username and password required", variant: "destructive" });
      return;
    }

    try {
      const res = await loginMutation.mutateAsync({
        data: { username, password }
      });
      
      setStationSession({
        stationId: res.station.id,
        stationName: res.station.name,
        token: res.token
      });
      
      setLocation('/dashboard');
    } catch (error) {
      toast({
        title: "Login Failed",
        description: "Invalid credentials. Please try again.",
        variant: "destructive"
      });
    }
  };

  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center p-6 bg-background">
      <div className="w-full max-w-sm neumorphic p-8">
        <div className="mb-8 text-center">
          <div className="w-16 h-16 bg-primary rounded-full mx-auto mb-4 primary-glow flex items-center justify-center text-primary-foreground text-2xl font-bold">
            R1
          </div>
          <h1 className="text-2xl font-bold text-foreground">Station Login</h1>
          <p className="text-muted-foreground text-sm mt-2">Loyalty System Portal</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="username" className="text-foreground font-medium ml-1">Username</Label>
            <Input 
              id="username"
              type="text" 
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="h-14 rounded-2xl neumorphic-inset border-none bg-background px-6 text-lg placeholder:text-muted-foreground/50 focus-visible:ring-primary"
              placeholder="station_id"
            />
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="password" className="text-foreground font-medium ml-1">Password</Label>
            <Input 
              id="password"
              type="password" 
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-14 rounded-2xl neumorphic-inset border-none bg-background px-6 text-lg placeholder:text-muted-foreground/50 focus-visible:ring-primary"
              placeholder="••••••••"
            />
          </div>

          <Button 
            type="submit" 
            disabled={loginMutation.isPending}
            className="w-full h-14 rounded-full bg-primary text-primary-foreground text-lg font-bold primary-glow border-none hover:bg-primary/90 mt-4"
          >
            {loginMutation.isPending ? <Loader2 className="w-6 h-6 animate-spin" /> : "Sign In"}
          </Button>
        </form>
      </div>
    </div>
  );
}
