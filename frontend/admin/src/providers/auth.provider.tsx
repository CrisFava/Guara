import UserService from '@services/user.service';
import { CancelledError, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { FirebaseError } from 'firebase/app';
import { onIdTokenChanged } from 'firebase/auth';
import type { AuthContextState } from 'frontend-shared/contexts/auth.context';
import { AuthContext } from 'frontend-shared/contexts/auth.context';
import type { UserProfile } from 'frontend-shared/models/user-profile.model';
import { createSession, deleteSession } from 'frontend-shared/server/session';
import type { CustomClaims } from 'frontend-shared/types/custom-claims.type';
import { auth } from 'frontend-shared/utils/firebase.util';
import { mapFirebaseError } from 'frontend-shared/utils/mapFirebaseError.util';
import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'react-toastify';

import { userProfileKeys } from '@/queries/user.queries';

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [authState, setAuthState] = useState<AuthContextState>({
    claims: null,
    userProfile: null,
    isLoadingProfile: true,
  });

  const downloadUserProfile = useCallback(
    async (claims?: CustomClaims) => {
      let profile: UserProfile | null = null;

      setAuthState((prev) => ({
        ...prev,
        ...(claims !== undefined && { claims }),
        isLoadingProfile: true,
      }));

      try {
        // Routed through the query cache so concurrent triggers (e.g. two
        // `onIdTokenChanged` firings racing) dedupe into a single network
        // call instead of each doing its own `getMe` + avatar round-trip.
        profile = await queryClient.fetchQuery({
          queryKey: userProfileKeys.detail(),
          queryFn: async () => {
            const p = await UserService.getMe();
            p.avatarUrl = await UserService.getAvatarUrl(p.uid);
            return p;
          },
        });
      } catch (err) {
        if (
          err instanceof FirebaseError &&
          err.code === 'functions/not-found'
        ) {
          await navigate({ to: '/auth/complete-account' });
        } else if (!(err instanceof CancelledError)) {
          // Query was cancelled by a concurrent removeQueries/refetch (e.g. sign-out
          // racing an in-flight fetch) — not an actual error, nothing to report.
          toast.error(mapFirebaseError(err));
        }
      } finally {
        setAuthState((prev) => ({
          ...prev,
          isLoadingProfile: false,
          userProfile: profile,
        }));
      }
    },
    [navigate, queryClient],
  );

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (user) => {
      if (!user) {
        await deleteSession().catch(() => {});
        queryClient.removeQueries({ queryKey: userProfileKeys.all });
        // Sem usuário no SDK, nenhuma chamada sai autenticada — manter claims
        // aqui deixaria a UI fingindo sessão ativa e as callables falhariam
        // com "unauthenticated" no backend.
        setAuthState({
          claims: null,
          userProfile: null,
          isLoadingProfile: false,
        });
        return;
      }

      const idTokenResult = await user.getIdTokenResult();
      const claims = idTokenResult.claims as CustomClaims;

      await createSession({
        data: {
          idToken: idTokenResult.token,
        },
      });

      if (claims.complete) {
        await downloadUserProfile(claims);
      } else {
        setAuthState((prev) => ({
          ...prev,
          claims,
        }));
      }
    });

    return unsubscribe;
  }, [downloadUserProfile, queryClient]);

  return (
    <AuthContext.Provider value={{ ...authState, downloadUserProfile }}>
      {children}
    </AuthContext.Provider>
  );
}
