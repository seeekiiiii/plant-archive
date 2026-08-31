import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { PlantForm } from '../components/PlantForm'
import { useSpaces } from '../hooks/useSpaces'
import { plantService, type PlantFormInput } from '../services/plantService'

export function PlantCreatePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { spaces, spacesById } = useSpaces()
  const [submitting, setSubmitting] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)

  async function handleSubmit(input: PlantFormInput) {
    setSubmitting(true)
    setServerError(null)
    try {
      const id = await plantService.createPlant(input)
      navigate(`/plants/${id}`)
    } catch (err) {
      setServerError(t('form.error.saveFailed'))
      console.error('[plant-archive] create plant failed:', err)
      setSubmitting(false)
    }
  }

  return (
    <div>
      <header className="mb-8">
        <p className="text-[10px] uppercase tracking-[0.25em] text-stone-400">
          {t('plantCreate.subtitle')}
        </p>
        <h1 className="mt-1 font-serif text-2xl text-stone-900">{t('plantCreate.title')}</h1>
        <p className="mt-2 text-sm text-stone-500">{t('plantCreate.hint')}</p>
      </header>

      <PlantForm
        initial={null}
        spaces={spaces}
        spacesById={spacesById}
        submitLabel={t('plantCreate.submit')}
        onSubmit={handleSubmit}
        onCancel={() => navigate('/plants')}
        submitting={submitting}
        serverError={serverError}
      />
    </div>
  )
}
