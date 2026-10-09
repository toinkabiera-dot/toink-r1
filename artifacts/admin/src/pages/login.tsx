//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useLocation } from "wouter";
import { useAdminLogin } from "@workspace/api-client-react";
import { setAdminCredentials, setAdminSession } from "@/lib/auth";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useState } from "react";

const loginSchema = z.object({
  username: z.string().min(1, "Username is required"),
  password: z.string().min(1, "Password is required"),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export default function Login() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const loginMutation = useAdminLogin();
  const [submitting, setSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      username: "",
      password: "",
    },
  });

  const onSubmit = (data: LoginFormValues) => {
    // Try master admin login first; on failure fall back to sub-account login.
    loginMutation.mutate(
      { data },
      {
        onSuccess: (result) => {
          setAdminCredentials(result.token, result.refreshToken);
          setAdminSession({
            isMaster: result.isMaster,
            fullName: result.fullName,
            allowedStations: result.allowedStations,
            permissions: result.permissions,
          });
          toast({ title: "Login successful" });
          setLocation("/dashboard");
        },
        onError: async () => {
          // Master login failed — try sub-account login
          setSubmitting(true);
          try {
            const r = await fetch("/api/auth/subaccount-login", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(data),
            });
            if (r.ok) {
              const result = await r.json();
              setAdminCredentials(result.token, result.refreshToken);
              setAdminSession({
                isMaster: false,
                fullName: result.fullName ?? "",
                allowedStations: result.allowedStations ?? [],
                permissions: result.permissions ?? {},
              });
              toast({ title: "Login successful" });
              setLocation("/dashboard");
              return;
            }
          } catch {}
          toast({
            title: "Login failed",
            description: "Invalid credentials. Please try again.",
            variant: "destructive",
          });
          setSubmitting(false);
        },
      }
    );
  };

  return (
    <div className="login-shell min-h-screen bg-background flex flex-col items-center justify-center p-4">
      <div className="login-card w-full max-w-md neumorphic p-8 md:p-12 flex flex-col items-center">
        <img src="/admin/r1-mobile-header-logo.png" alt="R1 Loyalty" className="w-20 h-20 object-contain drop-shadow-md mb-6" />
        
        <div className="w-full text-center mb-8">
          <p className="text-[10px] font-bold uppercase tracking-[.22em] text-primary mb-2">R1 Loyalty · Operations</p>
          <h1 className="text-3xl font-bold text-foreground mb-2">HQ Command</h1>
          <p className="text-muted-foreground text-center">Sign in to manage stations, members, and rewards.</p>
        </div>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="w-full space-y-6">
            <FormField
              control={form.control}
              name="username"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-foreground ml-1">Username</FormLabel>
                  <FormControl>
                    <Input 
                      placeholder="r1hqadmin" 
                      className="neumorphic-inset border-none h-14 rounded-2xl px-4 bg-background focus-visible:ring-primary focus-visible:ring-offset-0" 
                      {...field} 
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel className="text-foreground ml-1">Password</FormLabel>
                  <FormControl>
                    <Input 
                      type={showPassword ? "text" : "password"}
                      placeholder="••••••••" 
                      className="neumorphic-inset border-none h-14 rounded-2xl px-4 bg-background focus-visible:ring-primary focus-visible:ring-offset-0" 
                      {...field} 
                    />
                  </FormControl>
                  <label className="flex items-center gap-2 cursor-pointer w-fit ml-1 mt-1">
                    <input
                      type="checkbox"
                      checked={showPassword}
                      onChange={(e) => setShowPassword(e.target.checked)}
                      className="w-4 h-4 rounded accent-primary cursor-pointer"
                    />
                    <span className="text-sm text-muted-foreground select-none">Show password</span>
                  </label>
                  <FormMessage />
                </FormItem>
              )}
            />

            <Button 
              type="submit" 
              className="w-full h-14 rounded-2xl bg-primary hover:bg-primary/90 text-white font-bold text-lg shadow-[0_8px_20px_rgba(245,56,56,0.4)] hover:shadow-[0_4px_10px_rgba(245,56,56,0.4)] transition-all mt-4"
              disabled={loginMutation.isPending || submitting}
            >
              {(loginMutation.isPending || submitting) ? "Authenticating..." : "Access Command Center"}
            </Button>
          </form>
        </Form>
      </div>
    </div>
  );
}
